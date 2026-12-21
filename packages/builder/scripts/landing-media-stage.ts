// CLI parsing and atomic media staging for landing slideshow capture and verification.
import { randomBytes } from "node:crypto";
import { copyFile, lstat, mkdir, open, realpath, rename, rm, stat } from "node:fs/promises";
import path from "node:path";

export const SHOT_MEDIA_EXTENSIONS = ["avif", "webp", "webm", "mp4"] as const;
const SAFE_SHOT_ID = /^[a-z0-9][a-z0-9-]*$/;
const COMMIT_LOCK_NAME = ".landing-media-commit.lock";

export interface StagedShotCommit {
  readonly stagingDir: string;
  readonly shotId: string;
}

export type CaptureCliMode = "help" | "list" | "validate" | "dry-run" | "preview" | "record";

export interface CaptureCliOptions {
  readonly mode: CaptureCliMode;
  readonly json: boolean;
  readonly check: boolean;
  readonly shotIds: readonly string[] | null;
  readonly outDir: string;
  readonly scratchDir: string;
  readonly port: number;
}

export interface CheckCliOptions {
  readonly help: boolean;
  readonly shotIds: readonly string[] | null;
  readonly mediaDir: string;
  readonly scratchDir: string;
}

function appendShotArg(target: string[], rawValue: string): void {
  const parts = rawValue.split(",").map((part) => part.trim()).filter(Boolean);
  if (parts.length === 0) {
    throw Error("Empty --shot value. Pass one or more comma-separated shot IDs.");
  }
  target.push(...parts);
}

/** Parses CLI flags for capture-landing-media.ts and rejects unknown options or invalid ports. */
export function parseCaptureCliArgs(
  argv: readonly string[],
  defaults: { readonly outDir: string; readonly scratchDir: string; readonly port: number },
): CaptureCliOptions {
  let help = false;
  let list = false;
  let validate = false;
  let dryRun = false;
  let preview = false;
  let json = false;
  let check = false;
  let outDir = defaults.outDir;
  let scratchDir = defaults.scratchDir;
  let port = defaults.port;
  const requestedShots: string[] = [];
  let sawShotFlag = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "--") continue;
    if (arg === "--help" || arg === "-h") {
      help = true;
    } else if (arg === "--list") {
      list = true;
    } else if (arg === "--validate") {
      validate = true;
    } else if (arg === "--dry-run") {
      dryRun = true;
    } else if (arg === "--preview" || arg === "--scout") {
      preview = true;
    } else if (arg === "--json") {
      json = true;
    } else if (arg === "--check") {
      check = true;
    } else if (arg.startsWith("--shot=")) {
      sawShotFlag = true;
      appendShotArg(requestedShots, arg.slice("--shot=".length));
    } else if (arg === "--shot") {
      sawShotFlag = true;
      const next = argv[i + 1];
      if (!next || next.startsWith("-")) throw Error("Missing value after --shot.");
      appendShotArg(requestedShots, next);
      i++;
    } else if (arg.startsWith("--scratch=")) {
      const value = arg.slice("--scratch=".length).trim();
      if (!value) throw Error("Empty --scratch directory.");
      scratchDir = path.resolve(value);
    } else if (arg === "--scratch") {
      const next = argv[i + 1];
      if (!next || next.startsWith("-")) throw Error("Missing value after --scratch.");
      scratchDir = path.resolve(next);
      i++;
    } else if (arg.startsWith("--out=")) {
      const value = arg.slice("--out=".length).trim();
      if (!value) throw Error("Empty --out directory.");
      outDir = path.resolve(value);
    } else if (arg === "--out") {
      const next = argv[i + 1];
      if (!next || next.startsWith("-")) throw Error("Missing value after --out.");
      outDir = path.resolve(next);
      i++;
    } else if (arg.startsWith("--port=")) {
      port = Number(arg.slice("--port=".length));
    } else if (arg === "--port") {
      const next = argv[i + 1];
      if (!next || next.startsWith("-")) throw Error("Missing value after --port.");
      port = Number(next);
      i++;
    } else {
      throw Error(`Unknown option: ${arg}. Run with --help for usage.`);
    }
  }

  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw Error("Use a free landing capture port above 1023 (1024..65535).");
  }

  const mode: CaptureCliMode = help
    ? "help"
    : list
      ? "list"
      : validate
        ? "validate"
        : dryRun
          ? "dry-run"
          : preview
            ? "preview"
            : "record";

  return {
    mode,
    json,
    check,
    shotIds: sawShotFlag ? requestedShots : null,
    outDir,
    scratchDir,
    port,
  };
}

/** Parses CLI flags for check-landing-media.ts and rejects unknown options. */
export function parseCheckCliArgs(
  argv: readonly string[],
  defaults: { readonly mediaDir: string; readonly scratchDir: string },
): CheckCliOptions {
  let help = false;
  let mediaDir = defaults.mediaDir;
  let scratchDir = defaults.scratchDir;
  const requestedShots: string[] = [];
  let sawShotFlag = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "--") continue;
    if (arg === "--help" || arg === "-h") {
      help = true;
    } else if (arg.startsWith("--shot=")) {
      sawShotFlag = true;
      appendShotArg(requestedShots, arg.slice("--shot=".length));
    } else if (arg === "--shot") {
      sawShotFlag = true;
      const next = argv[i + 1];
      if (!next || next.startsWith("-")) throw Error("Missing value after --shot.");
      appendShotArg(requestedShots, next);
      i++;
    } else if (arg.startsWith("--media=")) {
      const value = arg.slice("--media=".length).trim();
      if (!value) throw Error("Empty --media directory.");
      mediaDir = path.resolve(value);
    } else if (arg === "--media") {
      const next = argv[i + 1];
      if (!next || next.startsWith("-")) throw Error("Missing value after --media.");
      mediaDir = path.resolve(next);
      i++;
    } else if (arg.startsWith("--scratch=")) {
      const value = arg.slice("--scratch=".length).trim();
      if (!value) throw Error("Empty --scratch directory.");
      scratchDir = path.resolve(value);
    } else if (arg === "--scratch") {
      const next = argv[i + 1];
      if (!next || next.startsWith("-")) throw Error("Missing value after --scratch.");
      scratchDir = path.resolve(next);
      i++;
    } else {
      throw Error(`Unknown option: ${arg}. Run with --help for usage.`);
    }
  }

  return {
    help,
    shotIds: sawShotFlag ? requestedShots : null,
    mediaDir,
    scratchDir,
  };
}

function assertSafeShotId(shotId: string): void {
  if (!SAFE_SHOT_ID.test(shotId)) {
    throw Error(`Unsafe shot ID "${shotId}". Use lowercase letters, digits and hyphens only.`);
  }
}

async function canonicalPath(target: string): Promise<string> {
  const resolved = path.resolve(target);
  return realpath(resolved).catch(() => resolved);
}

function pathsOverlap(a: string, b: string): boolean {
  if (a === b) return true;
  const relAB = path.relative(a, b);
  const relBA = path.relative(b, a);
  return (!relAB.startsWith("..") && !path.isAbsolute(relAB)) || (!relBA.startsWith("..") && !path.isAbsolute(relBA));
}

async function acquireCommitLock(outDir: string): Promise<() => Promise<void>> {
  const lockPath = path.join(outDir, COMMIT_LOCK_NAME);
  let handle;
  try {
    handle = await open(lockPath, "wx");
    await handle.writeFile(JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }) + "\n", "utf8");
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "EEXIST") {
      throw Error(`Another landing media promotion is already in progress in ${outDir} (lock: ${COMMIT_LOCK_NAME}).`);
    }
    throw error;
  } finally {
    await handle?.close();
  }
  return async () => {
    await rm(lockPath, { force: true });
  };
}

/** Creates an isolated per-shot staging directory under scratchDir so production media is never touched mid-encode. */
export async function stageShotOutputDir(scratchDir: string, shotId: string): Promise<string> {
  assertSafeShotId(shotId);
  const stagingDir = path.join(path.resolve(scratchDir), "staging", shotId);
  await rm(stagingDir, { recursive: true, force: true });
  await mkdir(stagingDir, { recursive: true });
  return stagingDir;
}

interface PlannedFile {
  readonly srcPath: string;
  readonly tmpPath: string;
  readonly backupPath: string;
  readonly finalPath: string;
  hadOriginal: boolean;
}

/**
 * Verifies all four encoded files exist and are non-empty for every shot in the batch, then promotes the entire
 * batch transactionally into outDir. If any backup or rename fails (for example EPERM on a locked destination file),
 * every prior file across all shots is rolled back byte-identical and all temporary files are removed.
 */
export async function commitStagedMediaBatch(
  shots: readonly StagedShotCommit[],
  outDir: string,
): Promise<readonly string[]> {
  if (shots.length === 0) throw Error("No staged shots provided to commit.");

  const seenShots = new Set<string>();
  const resolvedOut = await canonicalPath(outDir);
  const validatedShots: { readonly stagingDir: string; readonly shotId: string }[] = [];

  for (const shot of shots) {
    assertSafeShotId(shot.shotId);
    if (seenShots.has(shot.shotId)) {
      throw Error(`Duplicate shot ID in staged commit batch: ${shot.shotId}`);
    }
    seenShots.add(shot.shotId);
    const resolvedStaging = await canonicalPath(shot.stagingDir);
    if (pathsOverlap(resolvedStaging, resolvedOut)) {
      throw Error(`Staging directory (${resolvedStaging}) must not equal or overlap destination (${resolvedOut}).`);
    }
    for (const ext of SHOT_MEDIA_EXTENSIONS) {
      const name = `${shot.shotId}.${ext}`;
      const info = await stat(path.join(resolvedStaging, name)).catch(() => null);
      if (!info || !info.isFile() || info.size <= 0) {
        throw Error(`Staged media file is missing or empty: ${name}`);
      }
    }
    validatedShots.push({ stagingDir: resolvedStaging, shotId: shot.shotId });
  }

  await mkdir(resolvedOut, { recursive: true });
  const releaseLock = await acquireCommitLock(resolvedOut);
  const runId = `${process.pid}-${Date.now()}-${randomBytes(4).toString("hex")}`;
  const plan: PlannedFile[] = [];
  const copiedTemps: PlannedFile[] = [];
  const backedUp: PlannedFile[] = [];
  const promoted: PlannedFile[] = [];

  try {
    for (const shot of validatedShots) {
      for (const ext of SHOT_MEDIA_EXTENSIONS) {
        const name = `${shot.shotId}.${ext}`;
        plan.push({
          srcPath: path.join(shot.stagingDir, name),
          tmpPath: path.join(resolvedOut, `.${name}.stage-${runId}`),
          backupPath: path.join(resolvedOut, `.${name}.bak-${runId}`),
          finalPath: path.join(resolvedOut, name),
          hadOriginal: false,
        });
      }
    }

    // Phase 0: copy all staged payloads into same-directory temp files.
    for (const entry of plan) {
      await copyFile(entry.srcPath, entry.tmpPath);
      copiedTemps.push(entry);
    }

    // Phase 1: move any existing destination files to backups before touching final paths.
    for (const entry of plan) {
      const existing = await lstat(entry.finalPath).catch(() => null);
      if (existing) {
        await rename(entry.finalPath, entry.backupPath);
        entry.hadOriginal = true;
        backedUp.push(entry);
      }
    }

    // Phase 2: promote every staged temp into its final destination.
    for (const entry of plan) {
      await rename(entry.tmpPath, entry.finalPath);
      promoted.push(entry);
    }

    // Phase 3: all files promoted cleanly; remove backups.
    await Promise.all(backedUp.map((entry) => rm(entry.backupPath, { force: true })));
    return plan.map((entry) => entry.finalPath);
  } catch (error) {
    // Roll back any promoted files first, restoring originals or removing newly created files.
    for (let i = promoted.length - 1; i >= 0; i--) {
      const entry = promoted[i]!;
      if (entry.hadOriginal) {
        await rename(entry.backupPath, entry.finalPath).catch(() => {});
      } else {
        await rm(entry.finalPath, { force: true }).catch(() => {});
      }
    }
    // Restore any backed-up originals that had not yet been replaced in Phase 2.
    const promotedSet = new Set(promoted);
    for (let i = backedUp.length - 1; i >= 0; i--) {
      const entry = backedUp[i]!;
      if (!promotedSet.has(entry)) {
        await rename(entry.backupPath, entry.finalPath).catch(() => {});
      }
    }
    // Remove only our own temporary files; never touch unrelated files in outDir.
    await Promise.all(copiedTemps.map((entry) => rm(entry.tmpPath, { force: true })));
    throw error;
  } finally {
    await releaseLock();
  }
}

/**
 * Verifies all four encoded files exist and are non-empty in stagingDir, then promotes them into outDir
 * transactionally with rollback if any rename fails.
 */
export async function commitStagedShotMedia(
  stagingDir: string,
  outDir: string,
  shotId: string,
): Promise<readonly string[]> {
  return commitStagedMediaBatch([{ stagingDir, shotId }], outDir);
}
