// A debug pointer (workbench/debug) opens on its tick: the dock pauses and steps there in full rather than skipping
// ahead. A pointer taken while paused between two ticks also names how far the picture had blended from the tick
// before (`.live-mount[data-live-blend]`), so the dock lands on the tick before, steps once and holds that blend.
// The request stands until the dock is idle and shows it: a session taking over meanwhile (live-handover.ts) shows
// its own frame of the tick, so the dock seeks again, at most a few times.
import * as React from "react";
import type { FrameReply } from "./live-log.ts";
import type { Playback } from "./playback-paint.ts";

interface Want { tick: number; blend: number; tries: number }

const TRIES = 3;
const held = (want: Want): boolean => want.blend > 0 && want.tick > 0;

export function useDebugSeek(
  worker: React.RefObject<Worker | null>,
  busy: React.MutableRefObject<boolean>,
  idle: boolean,
  setRunning: (running: boolean) => void,
  commandRef: React.RefObject<(type: "step") => void>,
  playback: React.MutableRefObject<Playback>,
  output: FrameReply | null,
): void {
  const pending = React.useRef<Want | null>(null), at = React.useRef(-1);
  at.current = output?.frame.tick ?? -1;
  const seek = React.useCallback((want: Want): void => {
    if (!worker.current) return;
    const tick = held(want) ? want.tick - 1 : want.tick;
    pending.current = want;
    busy.current = true;
    worker.current.postMessage({ type: "seek", tick, restart: tick <= at.current, fidelity: "full" });
  }, []);
  React.useEffect(() => {
    const listen = (event: Event): void => {
      const detail = event instanceof CustomEvent ? event.detail as { action?: string; tick?: unknown; blend?: unknown } | null : null;
      const tick = detail?.tick, blend = typeof detail?.blend === "number" && detail.blend > 0 && detail.blend < 1 ? detail.blend : 0;
      if (detail?.action !== "seek-tick" || typeof tick !== "number" || !Number.isInteger(tick) || tick < 0) return;
      setRunning(false);
      seek({ tick, blend, tries: 1 });
    };
    window.addEventListener("noopolis:live-playback", listen);
    return () => window.removeEventListener("noopolis:live-playback", listen);
  }, []);
  React.useEffect(() => {
    const want = pending.current;
    if (!want || !output || busy.current || !idle) return;
    const tick = output.frame.tick;
    if (held(want) && tick === want.tick - 1) {
      playback.current.hold = want.blend;
      commandRef.current?.("step");
    } else if (tick === want.tick && (!held(want) || Math.abs((playback.current.fraction ?? 1) - want.blend) < 1e-4)) {
      pending.current = null;
    } else if (want.tries < TRIES) {
      seek({ ...want, tries: want.tries + 1 });
    } else {
      pending.current = null;
    }
  }, [output, idle]);
}
