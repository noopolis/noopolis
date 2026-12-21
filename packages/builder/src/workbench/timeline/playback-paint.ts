import * as React from "react";
import { frameTransition, type LiveFrame } from "../../simulation/live/index.ts";
import type { FrameReply } from "./live-log.ts";
import { reducedMotion } from "./live-playback-hooks.ts";
import { captureMode, settledFrame } from "./capture-lighting.ts";
export interface LiveView { setLiveFrame(frame: object | null, animate?: boolean): void }

type Frame = FrameReply["frame"];
type Sampler = NonNullable<ReturnType<typeof frameTransition>>;
// `hold`: a blend to show once and keep while paused (debug-seek.ts).
export interface Playback { frame?: Frame; fraction?: number; blend?: Sampler | null | false; shown?: LiveFrame; hold?: number }

// How far the paused picture has blended from the tick before, for a debug pointer (workbench/debug).
const markBlend = (target: HTMLElement, fraction: number | undefined): void => { target.dataset["liveBlend"] = String(Math.round((fraction ?? 1) * 1e4) / 1e4); };

export function usePlaybackPaint(target: HTMLElement | null, shown: FrameReply | null, previous: Frame | null,
  running: boolean, stepMs: number, handle: React.RefObject<LiveView | null>, visible: boolean, composedActive: boolean,
  playback: React.MutableRefObject<Playback>, show: (frame: LiveFrame, animate?: boolean) => void): void {
  React.useLayoutEffect(() => {
    if (!target || !shown || !visible || composedActive) return;
    const state = playback.current;
    if (state.frame !== shown.frame) {
      state.frame = shown.frame;
      state.fraction = 0;
      state.blend = !reducedMotion() && frameTransition(previous, shown.frame,
        !!target.closest(".map-panel")?.querySelector("[data-idle-actors]"));
    } else if (!running && state.shown && !(shown.done && shown.frame.scene)) {
      show(state.shown);
      markBlend(target, state.fraction);
      return;
    }
    const blend = state.blend;
    if (!running && blend && state.hold !== undefined) {
      state.fraction = state.hold;
      state.shown = blend(state.hold);
      delete state.hold;
      show(state.shown);
      markBlend(target, state.fraction);
      return;
    }
    if (!running || !blend || (state.fraction ?? 0) >= 1) {
      state.shown = shown.frame;
      state.fraction = 1;
      show(settledFrame(shown.frame, blend, !running && captureMode()));
      if (!running) markBlend(target, 1);
      return;
    }
    let raf = 0, drawn = -Infinity;
    const start = performance.now() - (state.fraction ?? 0) * stepMs;
    const paint = (now: number): void => {
      const part = Math.min(1, (now - start) / stepMs);
      if (part >= 1 || now - drawn >= 16) {
        state.fraction = part;
        state.shown = blend(part);
        show(state.shown, true);
        drawn = now;
      }
      if (part < 1) raf = requestAnimationFrame(paint);
    };
    raf = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(raf);
  }, [target, shown, running, stepMs, handle, visible, composedActive]);
}
