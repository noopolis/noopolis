import * as React from "react";
import { frameTransition, type LiveFrame, type SessionTrafficMeta } from "../../simulation/live/index.ts";
import { attachComposedWorld, composedWorld, wornAtTick } from "../shared/index.ts";
import type { FrameReply } from "./live-log.ts";
import { reducedMotion, type WeatherTiming } from "./live-speed.ts";
import { captureMode, settledFrame } from "./capture-lighting.ts";

const isLiveFrame = (frame: object): frame is LiveFrame => typeof (frame as { tick?: unknown }).tick === "number";

export interface LiveView { setLiveFrame(frame: object | null, animate?: boolean): void }

export function composeShownFrame(
  projectId: string,
  frame: LiveFrame,
  sessionTraffic: SessionTrafficMeta | undefined,
  preview: { closedRoads: string[]; roadsNextPass: boolean } | null,
  timing: WeatherTiming,
  stepMs: number,
  skyEpoch: number,
): LiveFrame & { playbackSecondsPerTick: number } {
  const rt = frame.renderTick ?? frame.tick;
  const base = sessionTraffic && !frame.traffic ? { ...frame, traffic: sessionTraffic } : frame;
  const worn = wornAtTick(projectId, frame.tick);
  return {
    ...base,
    ...preview,
    ...(worn && { worn }),
    rainTime: frame.rainTime ?? rt * timing.rainSecPerTick,
    cloudSecPerTick: frame.cloudSecPerTick ?? timing.cloudSecPerTick,
    tickSeconds: timing.tickSeconds,
    playbackSecondsPerTick: stepMs / 1000,
    skyEpoch,
  };
}

export function useComposedWorldSink(
  showRef: React.RefObject<(frame: LiveFrame | null | undefined, animate?: boolean) => void>,
  panelRef: React.RefObject<HTMLElement | null>,
): void {
  React.useEffect(() => {
    const detach = attachComposedWorld();
    composedWorld.setSink((frame, tick) => {
      if (isLiveFrame(frame)) showRef.current?.(frame, true);
      const panelEl = panelRef.current;
      if (panelEl) panelEl.dataset["composedTick"] = String(tick);
    });
    return () => { composedWorld.setSink(null); detach(); };
  }, []);
}

type Frame = FrameReply["frame"];
type Sampler = NonNullable<ReturnType<typeof frameTransition>>;
// `hold`: a blend to show once and keep while paused (debug-seek.ts).
export interface Playback { frame?: Frame; fraction?: number; blend?: Sampler | null | false; shown?: LiveFrame; hold?: number }

// How far the paused picture has blended from the tick before, for a debug pointer (workbench/debug).
const markBlend = (target: HTMLElement, fraction: number | undefined): void => { target.dataset["liveBlend"] = String(Math.round((fraction ?? 1) * 1e4) / 1e4); };

/** The longest a tick waits for its frame to be painted; after that the clock goes on without the picture. */
export const PAINT_WAIT_MS = 250;
/** Upper bound when a slow renderer keeps painting frames slower than PAINT_WAIT_MS, so ticks pace with frames instead of piling up. */
export const SLOW_PAINT_WAIT_MS = 2000;

/** Holds the next tick until this one is painted, so a slow renderer keeps up with the clock, for PAINT_WAIT_MS at most on fast or stalled views. */
export interface PaintGate {
  markPainted(frame: Frame): void;
  whenPainted(frame: Frame, step: () => void): () => void;
  clear(): void;
}

export function createPaintGate(now: () => number = () => performance.now()): PaintGate {
  let painted: Frame | null = null;
  let waiting: { frame: Frame; step: () => void; limit: ReturnType<typeof setTimeout> } | null = null;
  let waitStartedAt = 0;
  let slowLimit = PAINT_WAIT_MS;
  let slowFrame: Frame | null = null;
  const clearWait = (): void => {
    if (waiting) clearTimeout(waiting.limit);
    waiting = null;
  };
  const clear = (): void => {
    clearWait();
    waitStartedAt = 0;
    slowFrame = null;
  };
  const go = (): void => {
    const step = waiting?.step;
    clearWait();
    if (slowLimit > PAINT_WAIT_MS) slowLimit = Math.max(PAINT_WAIT_MS, Math.floor(slowLimit * 0.5));
    step?.();
  };
  return {
    markPainted(frame) {
      painted = frame;
      if (waitStartedAt > 0) {
        const elapsed = Math.max(0, now() - waitStartedAt);
        waitStartedAt = 0;
        const measured = Math.min(SLOW_PAINT_WAIT_MS, Math.max(PAINT_WAIT_MS, Math.ceil(elapsed * 1.25)));
        slowLimit = slowLimit === PAINT_WAIT_MS ? measured : Math.min(SLOW_PAINT_WAIT_MS, Math.max(PAINT_WAIT_MS, Math.round(slowLimit * 0.5 + measured * 0.5)));
        if (measured > PAINT_WAIT_MS) slowFrame = frame;
      }
      if (waiting?.frame === frame) {
        const step = waiting.step;
        clearWait();
        step();
      }
    },
    whenPainted(frame, step) {
      if (painted === frame) {
        waitStartedAt = 0;
        if (slowFrame !== frame) slowLimit = PAINT_WAIT_MS;
        slowFrame = null;
        step();
        return () => {};
      }
      clearWait();
      if (waitStartedAt === 0) waitStartedAt = now();
      const entry = { frame, step, limit: setTimeout(go, slowLimit) };
      waiting = entry;
      return () => { if (waiting === entry) clear(); };
    },
    clear,
  };
}

/** Schedules a discrete (non-blended) frame: synchronous when paused, coalesced onto rAF while running so rapid ticks never starve rAF. */
export function scheduleDiscretePaint(
  running: boolean,
  paint: () => void,
  requestFrame: (cb: FrameRequestCallback) => number = requestAnimationFrame,
  cancelFrame: (id: number) => void = cancelAnimationFrame,
): (() => void) | undefined {
  if (!running) {
    paint();
    return undefined;
  }
  const raf = requestFrame(() => paint());
  return () => cancelFrame(raf);
}

/** Coalesces seek-progress updates onto animation frames and paces heavy 3D preview paints on slow renderers. */
export interface SeekProgressCoalescer<T> {
  push(item: T): void;
  cancel(): void;
}

export function createSeekProgressCoalescer<T>(
  applyLabel: (item: T) => void,
  showFrame: (item: T) => void,
  {
    requestFrame = (cb: FrameRequestCallback) => requestAnimationFrame(cb),
    cancelFrame = (id: number) => cancelAnimationFrame(id),
    now = () => performance.now(),
  } = {},
): SeekProgressCoalescer<T> {
  let latest: T | undefined;
  let raf = 0;
  let painting = false;
  let paintedAt = 0;
  let nextPaintAt = -Infinity;
  const flush = (): void => {
    raf = 0;
    const item = latest;
    latest = undefined;
    if (item === undefined) return;
    applyLabel(item);
    const t = now();
    if (painting || t < nextPaintAt) return;
    painting = true;
    paintedAt = t;
    showFrame(item);
    // Measure how long the queued WebGL draw actually took across the next animation frame before allowing another preview.
    raf = requestFrame(() => {
      const gap = now() - paintedAt;
      painting = false;
      nextPaintAt = gap > 50 ? now() + Math.min(4000, gap * 6) : -Infinity;
      if (latest !== undefined) flush();
      else raf = 0;
    });
  };
  return {
    push(item) {
      latest = item;
      if (!raf) raf = requestFrame(flush);
    },
    cancel() {
      latest = undefined;
      painting = false;
      nextPaintAt = -Infinity;
      if (raf) { cancelFrame(raf); raf = 0; }
    },
  };
}

export function usePlaybackPaint(target: HTMLElement | null, shown: FrameReply | null, previous: Frame | null,
  running: boolean, stepMs: number, handle: React.RefObject<LiveView | null>, visible: boolean, composedActive: boolean,
  playback: React.MutableRefObject<Playback>, show: (frame: LiveFrame, animate?: boolean) => void,
  paintGate?: PaintGate): void {
  React.useLayoutEffect(() => {
    if (!target || !shown || !visible || composedActive) return;
    const state = playback.current;
    if (state.frame !== shown.frame) {
      state.frame = shown.frame;
      state.fraction = 0;
      // During a touch redraw the street already places the latest tick in slices. An
      // interpolated frame per display refresh would repeat the full agent and vehicle walk.
      const panel = target.closest(".map-panel");
      state.blend = !reducedMotion() && !(running && panel?.querySelector("[data-touch-view]"))
        && frameTransition(previous, shown.frame, !!panel?.querySelector("[data-idle-actors]"));
    } else if (!running && state.shown && !(shown.done && shown.frame.scene)) {
      show(state.shown);
      markBlend(target, state.fraction);
      paintGate?.markPainted(shown.frame);
      return;
    }
    const blend = state.blend;
    if (!running && blend && state.hold !== undefined) {
      state.fraction = state.hold;
      state.shown = blend(state.hold);
      delete state.hold;
      show(state.shown);
      markBlend(target, state.fraction);
      paintGate?.markPainted(shown.frame);
      return;
    }
    if (!running || !blend || (state.fraction ?? 0) >= 1) {
      state.shown = shown.frame;
      state.fraction = 1;
      const frame = settledFrame(shown.frame, blend, !running && captureMode());
      return scheduleDiscretePaint(running, () => {
        show(frame);
        if (!running) markBlend(target, 1);
        paintGate?.markPainted(shown.frame);
      });
    }
    let raf = 0, drawn = -Infinity;
    const start = performance.now() - (state.fraction ?? 0) * stepMs;
    const paint = (now: number): void => {
      const part = Math.min(1, (now - start) / stepMs);
      if (part >= 1 || now - drawn >= 16) {
        state.fraction = part;
        state.shown = blend(part);
        show(state.shown, true);
        paintGate?.markPainted(shown.frame);
        drawn = now;
      }
      if (part < 1) raf = requestAnimationFrame(paint);
    };
    raf = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(raf);
  }, [target, shown, running, stepMs, handle, visible, composedActive]);
}
