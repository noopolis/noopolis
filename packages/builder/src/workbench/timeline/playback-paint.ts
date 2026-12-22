import * as React from "react";
import { frameTransition, type LiveFrame, type SessionTrafficMeta } from "../../simulation/live/index.ts";
import { attachComposedWorld, composedWorld, wornAtTick } from "../shared/index.ts";
import type { FrameReply } from "./live-log.ts";
import { isLiveFrame, reducedMotion } from "./live-playback-hooks.ts";
import type { WeatherTiming } from "./live-speed.ts";
import { captureMode, settledFrame } from "./capture-lighting.ts";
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
export interface Playback {
  frame?: Frame; fraction?: number; blend?: Sampler | null | false; shown?: LiveFrame; hold?: number;
  paintedFrame?: Frame | undefined; onPainted?: (() => void) | undefined;
}

// Runs `fn` once `frame` has been drawn at least once on the world canvas, so slow renderers never skip animated ticks.
export function afterPainted(playback: React.MutableRefObject<Playback>, frame: Frame, fn: () => void): () => void {
  const state = playback.current;
  if (reducedMotion() || state.paintedFrame === frame) { fn(); return () => {}; }
  const run = (): void => { if (state.onPainted === run) state.onPainted = undefined; fn(); };
  state.onPainted = run;
  return () => { if (state.onPainted === run) state.onPainted = undefined; };
}

// How far the paused picture has blended from the tick before, for a debug pointer (workbench/debug).
const markBlend = (target: HTMLElement, fraction: number | undefined): void => { target.dataset["liveBlend"] = String(Math.round((fraction ?? 1) * 1e4) / 1e4); };

export function usePlaybackPaint(target: HTMLElement | null, shown: FrameReply | null, previous: Frame | null,
  running: boolean, stepMs: number, handle: React.RefObject<LiveView | null>, visible: boolean, composedActive: boolean,
  playback: React.MutableRefObject<Playback>, show: (frame: LiveFrame, animate?: boolean) => void): void {
  React.useLayoutEffect(() => {
    if (!target || !shown || !visible || composedActive) return;
    const state = playback.current;
    const markPainted = (): void => {
      state.paintedFrame = shown.frame;
      const notify = state.onPainted;
      state.onPainted = undefined;
      notify?.();
    };
    if (state.frame !== shown.frame) {
      state.frame = shown.frame;
      state.fraction = 0;
      state.blend = !reducedMotion() && frameTransition(previous, shown.frame,
        !!target.closest(".map-panel")?.querySelector("[data-idle-actors]"));
    } else if (!running && state.shown && state.paintedFrame === shown.frame && !(shown.done && shown.frame.scene)) {
      show(state.shown);
      markPainted();
      markBlend(target, state.fraction);
      return;
    }
    const blend = state.blend;
    if (!running && blend && state.hold !== undefined) {
      state.fraction = state.hold;
      state.shown = blend(state.hold);
      delete state.hold;
      show(state.shown);
      markPainted();
      markBlend(target, state.fraction);
      return;
    }
    if (!running || !state.shown) {
      state.shown = shown.frame;
      state.fraction = 1;
      show(settledFrame(shown.frame, blend, !running && captureMode()));
      markPainted();
      if (!running) markBlend(target, 1);
      return;
    }
    if (!blend || (state.fraction ?? 0) >= 1) {
      // Coalesce unblended live ticks onto requestAnimationFrame so high-speed playback never floods software WebGL.
      const raf = requestAnimationFrame(() => {
        state.shown = shown.frame;
        state.fraction = 1;
        show(settledFrame(shown.frame, blend, false));
        markPainted();
      });
      return () => cancelAnimationFrame(raf);
    }
    let raf = 0, drawn = -Infinity;
    const start = performance.now() - (state.fraction ?? 0) * stepMs;
    const paint = (now: number): void => {
      const part = Math.min(1, (now - start) / stepMs);
      if (part >= 1 || now - drawn >= 16) {
        state.fraction = part;
        state.shown = blend(part);
        show(state.shown, true);
        markPainted();
        drawn = now;
      }
      if (part < 1) raf = requestAnimationFrame(paint);
    };
    raf = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(raf);
  }, [target, shown, running, stepMs, handle, visible, composedActive]);
}
