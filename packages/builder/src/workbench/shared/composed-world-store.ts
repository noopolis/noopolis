// The composed run's world frames as seen by the browser: one shared store that the live dock reads to hand frames
// to the world (live from the run, or replayed from a sealed run folder) instead of stepping its own worker.
import {
  fetchReplayFrame,
  fetchReplayRuns,
  openComposedWorldStream,
  type ComposedFrameEvent,
  type ComposedWorldState,
  type ReplayRun,
} from "../../simulation/export/index.ts";
import { setReplayDefaultLook } from "../../worlds/contract/index.ts";

export type ComposedWorldMode = "idle" | "live" | "replay";

export interface ReplayView {
  runId: string;
  firstTick: number;
  lastTick: number;
  tick: number;
  playing: boolean;
  error?: string | undefined;
}

export interface ComposedWorldSnapshot {
  mode: ComposedWorldMode;
  /** The run state the stream last reported. */
  state: ComposedWorldState | null;
  /** Tick of the last frame handed to the world, or -1. */
  tick: number;
  replay: ReplayView | null;
  runs: readonly ReplayRun[];
}

type Sink = (frame: Record<string, unknown>, tick: number) => void;

const REPLAY_PLAY_MS = 250;
let snapshot: ComposedWorldSnapshot = { mode: "idle", state: null, tick: -1, replay: null, runs: [] };
const listeners = new Set<() => void>();
let sink: Sink | null = null;
let attached = 0;
let closeStream: (() => void) | null = null;
let seekToken = 0;
let playTimer: ReturnType<typeof setInterval> | undefined;

function publish(next: Partial<ComposedWorldSnapshot>): void {
  snapshot = { ...snapshot, ...next };
  for (const listener of listeners) listener();
}

export const composedWorld = {
  get: (): ComposedWorldSnapshot => snapshot,
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  /** The function that draws a frame in the world. The dock sets it while it is mounted. */
  setSink(next: Sink | null): void { sink = next; },
};

function deliver(event: ComposedFrameEvent): void {
  // Ticks only move forward in a live run; a replay may go anywhere.
  if (snapshot.mode === "live" && event.tick < snapshot.tick) return;
  sink?.(event.frame, event.tick);
  publish({ tick: event.tick });
}

function onState(state: ComposedWorldState): void {
  // The server repeats the state every second; only a change reaches the listeners.
  if (JSON.stringify(state) === JSON.stringify(snapshot.state) && state.active === (snapshot.mode === "live")) return;
  const live = state.active;
  if (live) { stopPlaying(); setReplayDefaultLook(null); }
  if (live && snapshot.mode !== "live") publish({ mode: "live", state, replay: null, tick: -1 });
  else if (!live && snapshot.mode === "live") publish({ mode: "idle", state, tick: -1 });
  else publish({ state });
}

/** Follows the live world stream while at least one dock is mounted. Returns the detach function. */
export function attachComposedWorld(): () => void {
  attached += 1;
  if (attached === 1) {
    closeStream = openComposedWorldStream({
      onState,
      onFrame: (event) => { if (snapshot.mode === "live") deliver(event); },
    });
  }
  let detached = false;
  return () => {
    if (detached) return;
    detached = true;
    attached -= 1;
    if (attached === 0) {
      closeStream?.();
      closeStream = null;
      stopPlaying();
      setReplayDefaultLook(null);
      publish({ mode: "idle", state: null, tick: -1, replay: null });
    }
  };
}

function stopPlaying(): void {
  clearInterval(playTimer);
  playTimer = undefined;
  if (snapshot.replay?.playing) publish({ replay: { ...snapshot.replay, playing: false } });
}

export async function refreshReplayRuns(signal?: AbortSignal): Promise<void> {
  publish({ runs: await fetchReplayRuns(signal) });
}

export async function seekReplay(tick: number): Promise<void> {
  const view = snapshot.replay;
  if (!view) return;
  const token = ++seekToken;
  const wanted = Math.min(view.lastTick, Math.max(view.firstTick, Math.round(tick)));
  try {
    const frame = await fetchReplayFrame(view.runId, wanted);
    if (token !== seekToken || !snapshot.replay || snapshot.replay.runId !== view.runId) return;
    sink?.(frame.frame, frame.tick);
    publish({ tick: frame.tick, replay: { ...snapshot.replay, tick: wanted, error: undefined } });
  } catch (err) {
    if (token !== seekToken || !snapshot.replay) return;
    publish({ replay: { ...snapshot.replay, error: err instanceof Error ? err.message : "Could not read the frame." } });
  }
}

/** Opens a sealed run in the world. Live frames take over again if a run starts. */
export async function openReplayRun(run: ReplayRun): Promise<void> {
  if (!run.frames || snapshot.mode === "live") return;
  stopPlaying();
  setReplayDefaultLook("current");
  publish({
    mode: "replay",
    tick: -1,
    replay: { runId: run.id, firstTick: run.frames.firstTick, lastTick: run.frames.lastTick, tick: run.frames.firstTick, playing: false },
  });
  await seekReplay(run.frames.firstTick);
}

export function closeReplayRun(): void {
  stopPlaying();
  setReplayDefaultLook(null);
  seekToken += 1;
  if (snapshot.mode === "replay") publish({ mode: "idle", replay: null, tick: -1 });
}

export function toggleReplayPlaying(): void {
  const view = snapshot.replay;
  if (!view) return;
  if (view.playing) {
    stopPlaying();
    return;
  }
  const start = view.tick >= view.lastTick ? view.firstTick : view.tick;
  publish({ replay: { ...view, playing: true } });
  void seekReplay(start);
  playTimer = setInterval(() => {
    const now = snapshot.replay;
    if (!now || !now.playing) return stopPlaying();
    if (now.tick >= now.lastTick) return stopPlaying();
    void seekReplay(now.tick + 1);
  }, REPLAY_PLAY_MS);
}
