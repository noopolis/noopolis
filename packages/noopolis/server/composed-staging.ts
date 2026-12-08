// Locates a simfile run's in-progress staging directory and reads its dynamics ticks (no simfile import).
// The staging naming and the world frame line shape mirror simfile's `dynamicsRunStagingPrefix` and
// `noopolis.world-live-frame.v1`; Noopolis only reads staging files and appends its own JSONL beside them.
import { access, open, readdir, realpath, stat } from "node:fs/promises";
import path from "node:path";

export const WORLD_FRAME_VERSION = "noopolis.world-live-frame.v1";
export const WORLD_FRAMES_RELATIVE_PATH = "raw/noopolis-world-live-frames.jsonl";
export const DYNAMICS_FRAMES_RELATIVE_PATH = "raw/frames.jsonl";
const DYNAMICS_FRAME_VERSION = "simfile.dynamics-run-frame.v1";

export interface WorldFrameLine {
  version: typeof WORLD_FRAME_VERSION;
  tick: number;
  frame: Record<string, unknown>;
}

/** Prefix of the hidden sibling directory a run writes into until it seals. */
export function stagingPrefix(outDir: string): string {
  return `.${path.basename(outDir)}.staging-`;
}

function isMissing(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: unknown }).code === "ENOENT";
}

async function sealed(outDir: string): Promise<boolean> {
  try {
    await access(path.join(outDir, "manifest.json"));
    return true;
  } catch {
    return false;
  }
}

/** The in-progress staging directory beside `outDir`, or undefined once sealed, before it exists, or when ambiguous. */
export async function findStagingDir(outDir: string): Promise<string | undefined> {
  if (await sealed(outDir)) return undefined;
  let entries;
  try {
    entries = await readdir(path.dirname(outDir), { withFileTypes: true });
  } catch (err) {
    if (isMissing(err)) return undefined;
    throw err;
  }
  const prefix = stagingPrefix(outDir);
  const found = entries.filter((e) => e.isDirectory() && e.name.startsWith(prefix));
  if (found.length !== 1) return undefined;
  return realpath(path.join(path.dirname(outDir), found[0]!.name));
}

/** Where the world frames live: staging while the run is in progress, the run folder once sealed. */
export async function worldFramesLocation(outDir: string): Promise<{ file: string; sealed: boolean } | undefined> {
  const staging = await findStagingDir(outDir);
  if (staging) return { file: path.join(staging, WORLD_FRAMES_RELATIVE_PATH), sealed: false };
  if (await sealed(outDir)) return { file: path.join(outDir, WORLD_FRAMES_RELATIVE_PATH), sealed: true };
  return undefined;
}

/** Bytes of `file` from `offset` (0 when the file shrank), plus its size. Missing files read as empty. */
export async function readFromOffset(file: string, offset: number): Promise<{ bytes: Buffer; start: number; size: number }> {
  let size: number;
  try {
    size = (await stat(file)).size;
  } catch {
    return { bytes: Buffer.alloc(0), start: offset, size: offset };
  }
  const start = offset > size ? 0 : offset;
  if (size === start) return { bytes: Buffer.alloc(0), start, size };
  const handle = await open(file, "r");
  try {
    const bytes = Buffer.alloc(size - start);
    const { bytesRead } = await handle.read(bytes, 0, bytes.length, start);
    return { bytes: bytes.subarray(0, bytesRead), start, size };
  } finally {
    await handle.close();
  }
}

export interface DynamicsTicks {
  /** Highest dynamics tick seen at or before the new offset, or `previous` when none arrived. */
  maxTick: number;
  nextOffsetBytes: number;
}

/** Tails the dynamics `raw/frames.jsonl` from a byte offset and reports monotonic tick progress. A torn last line waits. */
export async function readDynamicsTicks(stagingDir: string, offsetBytes: number, previous = -1): Promise<DynamicsTicks> {
  const { bytes, start } = await readFromOffset(path.join(stagingDir, DYNAMICS_FRAMES_RELATIVE_PATH), offsetBytes);
  // The file never shrinks; a smaller one means a different run, so the tick count starts over.
  let maxTick = start < offsetBytes ? -1 : previous;
  let cursor = 0;
  while (cursor < bytes.length) {
    const newline = bytes.indexOf(0x0a, cursor);
    if (newline < 0) break;
    const text = bytes.subarray(cursor, newline).toString("utf8").trim();
    cursor = newline + 1;
    if (!text) continue;
    try {
      const row = JSON.parse(text) as { version?: unknown; tick?: unknown };
      if (row.version === DYNAMICS_FRAME_VERSION && typeof row.tick === "number" && Number.isInteger(row.tick) && row.tick > maxTick) {
        maxTick = row.tick;
      }
    } catch { /* malformed complete line: skip */ }
  }
  return { maxTick, nextOffsetBytes: start + cursor };
}

export function formatWorldFrameLine(tick: number, frame: unknown): string {
  return `${JSON.stringify({ version: WORLD_FRAME_VERSION, tick, frame })}\n`;
}

export interface ParsedWorldFrames {
  lines: WorldFrameLine[];
  nextOffsetBytes: number;
}

/** Complete, well-formed world frame lines from `offsetBytes`; a torn final line is left for the next read. */
export function parseWorldFrameLines(bytes: Buffer, offsetBytes: number): ParsedWorldFrames {
  const lines: WorldFrameLine[] = [];
  let cursor = Math.max(0, Math.min(offsetBytes, bytes.length));
  while (cursor < bytes.length) {
    const newline = bytes.indexOf(0x0a, cursor);
    if (newline < 0) break;
    const text = bytes.subarray(cursor, newline).toString("utf8").trim();
    cursor = newline + 1;
    if (!text) continue;
    try {
      const row = JSON.parse(text) as Partial<WorldFrameLine>;
      if (
        row.version === WORLD_FRAME_VERSION && typeof row.tick === "number" && Number.isInteger(row.tick)
        && typeof row.frame === "object" && row.frame !== null && !Array.isArray(row.frame)
      ) {
        lines.push({ version: WORLD_FRAME_VERSION, tick: row.tick, frame: row.frame });
      }
    } catch { /* skip */ }
  }
  return { lines, nextOffsetBytes: cursor };
}

export async function readWorldFrameLines(file: string, offsetBytes: number): Promise<ParsedWorldFrames> {
  const { bytes, start } = await readFromOffset(file, offsetBytes);
  const parsed = parseWorldFrameLines(bytes, 0);
  return { lines: parsed.lines, nextOffsetBytes: start + parsed.nextOffsetBytes };
}

/** The newest complete world frame in a file (reading only its tail) and the offset just past the last complete line. */
export async function readLastWorldFrame(file: string, tailBytes = 8 * 1024 * 1024): Promise<{ line: WorldFrameLine | undefined; endOffsetBytes: number }> {
  let size: number;
  try {
    size = (await stat(file)).size;
  } catch {
    return { line: undefined, endOffsetBytes: 0 };
  }
  const from = Math.max(0, size - tailBytes);
  const { bytes } = await readFromOffset(file, from);
  const lastNewline = bytes.lastIndexOf(0x0a);
  const endOffsetBytes = lastNewline < 0 ? from : from + lastNewline + 1;
  // A cut at `from` may leave a partial first line; drop it unless the read began at the file start.
  const firstLine = from > 0 ? bytes.indexOf(0x0a) + 1 : 0;
  const parsed = parseWorldFrameLines(bytes.subarray(firstLine, lastNewline < 0 ? 0 : lastNewline + 1), 0);
  return { line: parsed.lines[parsed.lines.length - 1], endOffsetBytes };
}
