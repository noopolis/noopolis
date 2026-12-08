// While a composed simfile run is live, steps the preview engine in lockstep with the run's dynamics ticks and
// appends each frame to `raw/noopolis-world-live-frames.jsonl` in the run's staging directory.
import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { readComposedRunState, type ComposedRunState } from "./composed-run-state.ts";
import {
  findStagingDir,
  formatWorldFrameLine,
  readDynamicsTicks,
  WORLD_FRAMES_RELATIVE_PATH,
} from "./composed-staging.ts";
import { journalWorldTick, readComposedJournal } from "./composed-run-journal.ts";
import { openWorldEngine, type OpenWorldEngine, type WorldEngine } from "./composed-world-engine.ts";

export interface WorldPumpStatus {
  /** True while a pump is tailing a run. */
  active: boolean;
  /** Latest dynamics tick the run reported, or -1. */
  simTick: number;
  /** Latest world frame tick written, or -1. */
  frameTick: number;
  /** Dynamics ticks per real second over the last few seconds. */
  ticksPerSecond: number;
  /** Simulated seconds per real second (ticksPerSecond times the engine's seconds per tick). */
  simSpeed: number;
  error?: string | undefined;
}

export interface PumpDeps {
  openEngine: OpenWorldEngine;
  now(): number;
  pidAlive(pid: number): boolean;
  intervalMs: number;
}

interface PumpContext {
  root: string;
  engine: WorldEngine | null;
  engineFailed: boolean;
  offsetBytes: number;
  simTick: number;
  frameTick: number;
  samples: { at: number; tick: number }[];
  error: string | undefined;
  runId: string | undefined;
  busy: boolean;
  /** True once the run's staging holds dynamics frames; until then the phase journal supplies the tick. */
  viewerTraceSeen: boolean;
}

const SPEED_WINDOW_MS = 8000;
const STEP_BATCH = 200;

function defaultPidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

const defaultDeps: PumpDeps = { openEngine: openWorldEngine, now: Date.now, pidAlive: defaultPidAlive, intervalMs: 250 };
const pumps = new Map<string, { ctx: PumpContext; timer: NodeJS.Timeout; deps: PumpDeps }>();

function newContext(root: string): PumpContext {
  return {
    root, engine: null, engineFailed: false, offsetBytes: 0, simTick: -1, frameTick: -1, samples: [],
    error: undefined, runId: undefined, busy: false, viewerTraceSeen: false,
  };
}

function recordSample(ctx: PumpContext, at: number, tick: number): void {
  const last = ctx.samples[ctx.samples.length - 1];
  if (last && last.tick === tick) return;
  ctx.samples.push({ at, tick });
  while (ctx.samples.length > 2 && at - ctx.samples[0]!.at > SPEED_WINDOW_MS) ctx.samples.shift();
}

function ticksPerSecond(ctx: PumpContext): number {
  const first = ctx.samples[0];
  const last = ctx.samples[ctx.samples.length - 1];
  if (!first || !last || last.at <= first.at) return 0;
  return Math.max(0, ((last.tick - first.tick) / (last.at - first.at)) * 1000);
}

/** One pass: read new dynamics ticks, step the engine up to them and append the frames. Returns false when the run is over. */
export async function pumpOnce(ctx: PumpContext, state: ComposedRunState | null, deps: PumpDeps): Promise<boolean> {
  if (!state || !deps.pidAlive(state.pid)) return false;
  if (ctx.runId !== state.runId) Object.assign(ctx, newContext(ctx.root), { runId: state.runId, busy: ctx.busy });
  const staging = await findStagingDir(state.runOutDir);
  if (!staging) return true;
  const ticks = await readDynamicsTicks(staging, ctx.offsetBytes, ctx.viewerTraceSeen ? ctx.simTick : -1);
  ctx.offsetBytes = ticks.nextOffsetBytes;
  if (ticks.maxTick >= 0) ctx.viewerTraceSeen = true;
  let tick = ticks.maxTick;
  if (!ctx.viewerTraceSeen) tick = journalWorldTick(await readComposedJournal(state.journalPath), deps.now());
  if (tick > ctx.simTick) {
    ctx.simTick = tick;
    recordSample(ctx, deps.now(), ctx.simTick);
  }
  if (ctx.simTick < 0 || ctx.engineFailed) return true;
  if (!ctx.engine) {
    try {
      ctx.engine = await deps.openEngine(ctx.root, path.join(state.supportRoot, "world-frames"));
    } catch (err) {
      ctx.engineFailed = true;
      ctx.error = err instanceof Error ? err.message : "Could not open the world engine.";
      return true;
    }
  }
  const engine = ctx.engine;
  if (engine.done || engine.tick >= ctx.simTick) return true;
  const frames = engine.stepTo(ctx.simTick, STEP_BATCH);
  if (!frames.length) return true;
  const file = path.join(staging, WORLD_FRAMES_RELATIVE_PATH);
  try {
    await mkdir(path.dirname(file), { recursive: true });
    await appendFile(file, frames.map((frame) => formatWorldFrameLine(frame.tick, frame)).join(""));
  } catch {
    // The run sealed and staging moved: nothing more to write.
    return false;
  }
  ctx.frameTick = frames[frames.length - 1]!.tick;
  return true;
}

function statusOf(ctx: PumpContext, active: boolean): WorldPumpStatus {
  const tps = active ? ticksPerSecond(ctx) : 0;
  return {
    active,
    simTick: ctx.simTick,
    frameTick: ctx.frameTick,
    ticksPerSecond: Math.round(tps * 100) / 100,
    simSpeed: Math.round(tps * (ctx.engine?.simSecondsPerTick ?? 0) * 10) / 10,
    ...(ctx.error ? { error: ctx.error } : {}),
  };
}

const finished = new Map<string, WorldPumpStatus>();

export function worldPumpStatus(root: string): WorldPumpStatus | undefined {
  const entry = pumps.get(root);
  if (entry) return statusOf(entry.ctx, true);
  return finished.get(root);
}

export function stopWorldPump(root: string): void {
  const entry = pumps.get(root);
  if (!entry) return;
  clearInterval(entry.timer);
  pumps.delete(root);
  finished.set(root, statusOf(entry.ctx, false));
}

/** Starts (once per folder) the loop that mirrors the live run's ticks into world frames. */
export function ensureWorldPump(root: string, overrides: Partial<PumpDeps> = {}): void {
  if (pumps.has(root)) return;
  const deps: PumpDeps = { ...defaultDeps, ...overrides };
  const ctx = newContext(root);
  finished.delete(root);
  const timer = setInterval(() => {
    if (ctx.busy) return;
    ctx.busy = true;
    void readComposedRunState(root)
      .then((state) => pumpOnce(ctx, state, deps))
      .then((more) => { if (!more) stopWorldPump(root); })
      .catch((err: unknown) => {
        ctx.error = err instanceof Error ? err.message : "World frame pump failed.";
      })
      .finally(() => { ctx.busy = false; });
  }, deps.intervalMs);
  timer.unref();
  pumps.set(root, { ctx, timer, deps });
}

export function newPumpContextForTest(root: string): PumpContext {
  return newContext(root);
}
