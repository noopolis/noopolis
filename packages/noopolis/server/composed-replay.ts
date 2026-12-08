// Opens sealed run folders under .noopolis/runs for replay: lists them and serves one recorded world frame by tick.
// Reads `raw/noopolis-world-live-frames.jsonl` only, so replay needs no Docker, Spawnfile or Simfile.
import { createReadStream } from "node:fs";
import { open, readdir, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { BoundaryError } from "@noopolis/model/folder";
import { WORLD_FRAMES_RELATIVE_PATH, parseWorldFrameLines, type WorldFrameLine } from "./composed-staging.ts";

export const RUNS_RELATIVE_DIR = ".noopolis/runs";
const RUN_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/u;

interface IndexEntry { tick: number; offset: number; length: number }
interface FrameIndex { size: number; mtimeMs: number; entries: IndexEntry[] }
const indexes = new Map<string, FrameIndex>();

export interface ReplayRun {
  id: string;
  frames: { count: number; firstTick: number; lastTick: number } | null;
}

const TICK_AT_START = /"tick":(\d+)/u;

/** One pass over the JSONL that records where each complete line starts, without holding the frames in memory. */
async function buildIndex(file: string): Promise<IndexEntry[]> {
  const entries: IndexEntry[] = [];
  let carry: Buffer = Buffer.alloc(0);
  let carryStart = 0;
  for await (const chunk of createReadStream(file) as AsyncIterable<Buffer>) {
    const data = carry.length ? Buffer.concat([carry, chunk]) : chunk;
    let cursor = 0;
    for (;;) {
      const newline = data.indexOf(0x0a, cursor);
      if (newline < 0) break;
      const head = data.subarray(cursor, Math.min(newline, cursor + 120)).toString("utf8");
      const match = TICK_AT_START.exec(head);
      if (match) entries.push({ tick: Number(match[1]), offset: carryStart + cursor, length: newline - cursor + 1 });
      cursor = newline + 1;
    }
    carry = data.subarray(cursor);
    carryStart += cursor;
  }
  return entries;
}

async function frameIndex(file: string): Promise<FrameIndex | null> {
  let info;
  try {
    info = await stat(file);
  } catch {
    return null;
  }
  const cached = indexes.get(file);
  if (cached && cached.size === info.size && cached.mtimeMs === info.mtimeMs) return cached;
  const entries = await buildIndex(file);
  const next = { size: info.size, mtimeMs: info.mtimeMs, entries };
  indexes.set(file, next);
  return next;
}

/** The real path of a sealed run folder under the project, or a BoundaryError for ids that are not one. */
export async function resolveSealedRun(root: string, id: unknown): Promise<string> {
  if (typeof id !== "string" || !RUN_ID.test(id)) throw new BoundaryError("Invalid run id", 400);
  const runsDir = path.join(root, RUNS_RELATIVE_DIR);
  const dir = await realpath(path.join(runsDir, id)).catch(() => null);
  const runsReal = await realpath(runsDir).catch(() => null);
  if (!dir || !runsReal || path.dirname(dir) !== runsReal) throw new BoundaryError("Run not found", 404);
  if (!(await stat(path.join(dir, "manifest.json")).catch(() => null))) throw new BoundaryError("Run is not sealed", 404);
  return dir;
}

export async function listSealedRuns(root: string): Promise<ReplayRun[]> {
  const runsDir = path.join(root, RUNS_RELATIVE_DIR);
  const names = await readdir(runsDir, { withFileTypes: true }).catch(() => []);
  const runs: ReplayRun[] = [];
  for (const entry of names.filter((e) => e.isDirectory() && RUN_ID.test(e.name)).sort((a, b) => b.name.localeCompare(a.name))) {
    const dir = await resolveSealedRun(root, entry.name).catch(() => null);
    if (!dir) continue;
    const index = await frameIndex(path.join(dir, WORLD_FRAMES_RELATIVE_PATH));
    const list = index?.entries ?? [];
    runs.push({
      id: entry.name,
      frames: list.length
        ? { count: list.length, firstTick: list[0]!.tick, lastTick: list[list.length - 1]!.tick }
        : null,
    });
  }
  return runs;
}

/** The recorded frame at `tick`, or the nearest earlier one (the first when `tick` precedes the record). */
export async function readReplayFrame(root: string, id: unknown, tick: number): Promise<WorldFrameLine | null> {
  const dir = await resolveSealedRun(root, id);
  const file = path.join(dir, WORLD_FRAMES_RELATIVE_PATH);
  const index = await frameIndex(file);
  const list = index?.entries ?? [];
  if (!list.length) return null;
  let lo = 0;
  let hi = list.length - 1;
  let at = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid]!.tick <= tick) { at = mid; lo = mid + 1; } else hi = mid - 1;
  }
  const entry = list[at]!;
  const handle = await open(file, "r");
  try {
    const bytes = Buffer.alloc(entry.length);
    await handle.read(bytes, 0, entry.length, entry.offset);
    return parseWorldFrameLines(bytes, 0).lines[0] ?? null;
  } finally {
    await handle.close();
  }
}
