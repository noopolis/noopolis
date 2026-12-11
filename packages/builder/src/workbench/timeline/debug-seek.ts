// A debug pointer (workbench/debug) opens on its tick: the dock pauses and steps there in full rather than skipping
// ahead. A pointer taken while paused between two ticks also names how far the picture had blended from the tick
// before (`.live-mount[data-live-blend]`), so the dock lands on the tick before, steps once and holds that blend.
import * as React from "react";
import type { FrameReply } from "./live-log.ts";
import type { Playback } from "./playback-paint.ts";

export function useDebugSeek(
  worker: React.RefObject<Worker | null>,
  busy: React.MutableRefObject<boolean>,
  setRunning: (running: boolean) => void,
  commandRef: React.RefObject<(type: "step") => void>,
  playback: React.MutableRefObject<Playback>,
  output: FrameReply | null,
): void {
  const pending = React.useRef<{ tick: number; blend: number } | null>(null);
  React.useEffect(() => {
    const seek = (event: Event): void => {
      const detail = event instanceof CustomEvent ? event.detail as { action?: string; tick?: unknown; blend?: unknown } | null : null;
      const tick = detail?.tick, blend = typeof detail?.blend === "number" && detail.blend > 0 && detail.blend < 1 ? detail.blend : 0;
      if (detail?.action !== "seek-tick" || !worker.current || typeof tick !== "number" || !Number.isInteger(tick) || tick < 0) return;
      const held = blend > 0 && tick > 0;
      pending.current = held ? { tick, blend } : null;
      setRunning(false);
      busy.current = true;
      worker.current.postMessage({ type: "seek", tick: held ? tick - 1 : tick, fidelity: "full" });
    };
    window.addEventListener("noopolis:live-playback", seek);
    return () => window.removeEventListener("noopolis:live-playback", seek);
  }, []);
  React.useEffect(() => {
    const want = pending.current;
    if (!want || !output || busy.current || output.frame.tick !== want.tick - 1) return;
    pending.current = null;
    playback.current.hold = want.blend;
    commandRef.current?.("step");
  }, [output]);
}
