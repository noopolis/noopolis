// Folder-boundary primitives: contained path resolution, symlink refusal,
// bounded reads, atomic writes and a cross-process lock.
import { createHash } from "node:crypto";
import { promises as fs, constants as C } from "node:fs";
import path from "node:path";

export const MAX_READ_BYTES = 1024 * 1024;

export class BoundaryError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "BoundaryError";
    this.status = status;
  }
}

export function sha256(data: string | Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

/**
 * Normalise a caller-supplied relative path ("a/b.yaml") into POSIX segments.
 * Rejects absolute paths, drive letters, NUL, backslashes, "." / ".." segments
 * and sensitive names. Returns the canonical "a/b.yaml" string.
 */
export function cleanRelative(rel: unknown, { allowNoopolis = false } = {}): string {
  if (typeof rel !== "string" || rel.length === 0 || rel.length > 512) {
    throw new BoundaryError(`Invalid path: ${JSON.stringify(rel)}`);
  }
  if (rel.includes("\0") || rel.includes("\\") || /^[a-zA-Z]:/.test(rel) || rel.startsWith("/")) {
    throw new BoundaryError(`Path must be relative: ${JSON.stringify(rel)}`);
  }
  const segments = rel.split("/").filter((s) => s !== "");
  if (segments.length === 0) throw new BoundaryError(`Invalid path: ${JSON.stringify(rel)}`);
  for (const seg of segments) {
    if (seg === "." || seg === "..") throw new BoundaryError(`Path escapes folder: ${rel}`);
    if (!allowNoopolis && seg.startsWith("."))
      throw new BoundaryError(`Hidden input path is outside the project format: ${rel}`);
  }
  if (!allowNoopolis && segments[0]?.toLowerCase() === ".noopolis") {
    throw new BoundaryError(`Reserved path: ${rel}`);
  }
  return segments.join("/");
}

/**
 * Check every existing component of root/rel with lstat. Symlinks anywhere
 * below root are refused. Returns { abs, exists, isFile }.
 */
export interface ContainedPath { abs: string; exists: boolean; isFile: boolean; isDir?: boolean }
const code = (error: unknown): unknown => (error as NodeJS.ErrnoException | null)?.code;

export async function inspectContained(root: string, rel: unknown): Promise<ContainedPath> {
  const segments = cleanRelative(rel, { allowNoopolis: true }).split("/");
  let cur = root;
  for (let i = 0; i < segments.length; i++) {
    cur = path.join(cur, segments[i] as string);
    let st;
    try {
      st = await fs.lstat(cur);
    } catch (err) {
      if (code(err) === "ENOENT") return { abs: path.join(root, ...segments), exists: false, isFile: false };
      throw err;
    }
    if (st.isSymbolicLink())
      throw new BoundaryError(`Refusing symlink inside folder: ${segments.slice(0, i + 1).join("/")}`, 409);
    const last = i === segments.length - 1;
    if (!last && !st.isDirectory()) throw new BoundaryError(`Not a directory: ${segments.slice(0, i + 1).join("/")}`, 409);
    if (last) return { abs: cur, exists: true, isFile: st.isFile(), isDir: st.isDirectory() };
  }
  return { abs: cur, exists: false, isFile: false };
}

/** Read a regular, non-symlinked file inside root. Returns Buffer or null. */
export async function readContained(root: string, rel: unknown, maxBytes = MAX_READ_BYTES): Promise<Buffer | null> {
  const info = await inspectContained(root, rel);
  if (!info.exists) return null;
  if (!info.isFile) throw new BoundaryError(`Not a regular file: ${rel}`, 409);
  const fh = await fs.open(info.abs, C.O_RDONLY | (C.O_NOFOLLOW ?? 0));
  try {
    const st = await fh.stat();
    if (st.size > maxBytes) throw new BoundaryError(`File too large: ${rel}`, 413);
    return await fh.readFile();
  } finally {
    await fh.close();
  }
}

/** mkdir -p below root, refusing symlinked or non-directory components. */
export async function ensureDirContained(root: string, relDir: string): Promise<string> {
  if (!relDir) return root;
  let cur = root;
  for (const seg of relDir.split("/")) {
    cur = path.join(cur, seg);
    try {
      await fs.mkdir(cur, { mode: 0o755 });
    } catch (err) {
      if (code(err) !== "EEXIST") throw err;
    }
    const st = await fs.lstat(cur);
    if (st.isSymbolicLink() || !st.isDirectory()) {
      throw new BoundaryError(`Refusing non-directory or symlink: ${path.relative(root, cur)}`, 409);
    }
  }
  return cur;
}

/**
 * Cross-process lock: an O_EXCL file under .noopolis. Locks older than
 * `staleMs` are considered abandoned.
 */
export async function withFolderLock<T>(root: string, fn: () => Promise<T>, staleMs = 30_000): Promise<T> {
  await ensureDirContained(root, ".noopolis");
  const lockAbs = path.join(root, ".noopolis", "lock");
  for (let attempt = 0; ; attempt++) {
    try {
      const fh = await fs.open(lockAbs, C.O_WRONLY | C.O_CREAT | C.O_EXCL | (C.O_NOFOLLOW ?? 0), 0o644);
      await fh.writeFile(String(process.pid));
      await fh.close();
      break;
    } catch (err) {
      if (code(err) !== "EEXIST") throw err;
      const st = await fs.lstat(lockAbs).catch(() => null);
      const owner = st?.isFile() && !st.isSymbolicLink() ? Number(await fs.readFile(lockAbs, "utf8").catch(() => "")) : 0;
      let gone = false;
      if (Number.isSafeInteger(owner) && owner > 0) {
        try {
          process.kill(owner, 0);
        } catch (error) {
          gone = code(error) === "ESRCH";
        }
      }
      if (gone && st && Date.now() - st.mtimeMs > staleMs) {
        await fs.rm(lockAbs, { force: true });
        continue;
      }
      if (attempt > 40) throw new BoundaryError("Folder is locked by another Noopolis save", 423);
      await new Promise((r) => setTimeout(r, 50));
    }
  }
  try {
    return await fn();
  } finally {
    await fs.rm(lockAbs, { force: true });
  }
}
