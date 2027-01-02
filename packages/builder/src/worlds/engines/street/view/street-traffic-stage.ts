// A moving map can receive another clock tick while people for this picture are still
// being placed. Finish one consistent picture, then take only the newest animation tick.
import { qualityChoice, type WorkSteps } from "../../../core/index.ts";
import type { SceneCamera } from "../../../shared/layout/index.ts";
import { automaticPhone } from "../../../shared/three/index.ts";
import type { StreetLive } from "./street-live.ts";
import type { DrawnTraffic } from "./street-walkers.ts";

const allowance = 12;

export function trafficStage(live: StreetLive, again: () => void, signal: AbortSignal) {
  let work: WorkSteps<DrawnTraffic> | undefined;
  let clock: number | undefined, spent = 0;
  let latest: (() => void) | undefined, wake = 0;
  let previous: SceneCamera | undefined, selected: string | null | undefined, stands = false;
  const begin = () => {
    const now = globalThis.document?.timeline?.currentTime;
    if (typeof now !== "number" || clock !== now) { clock = typeof now === "number" ? now : undefined; spent = 0; }
  };
  const cancel = () => {
    work = previous = undefined;
    if (latest && !wake) wake = requestAnimationFrame(() => {
      const next = latest;
      wake = 0; latest = undefined;
      next?.();
    });
  };
  signal.addEventListener("abort", () => {
    latest = undefined;
    if (wake) cancelAnimationFrame(wake);
    cancel();
  }, { once: true });
  return {
    cancel,
    // A seek or stop always replaces an unfinished picture. No earlier animation can undo it.
    hold(next?: () => void): boolean {
      latest = undefined;
      if (wake) { cancelAnimationFrame(wake); wake = 0; }
      if (work && next) { latest = next; return true; }
      cancel();
      return false;
    },
    set(frame: unknown) {
      if (!(globalThis.navigator?.maxTouchPoints > 0) || !automaticPhone()) return live.set(frame);
      begin();
      const start = performance.now(), pending = live.set(frame);
      spent += performance.now() - start;
      return pending;
    },
    draw(active: boolean, cut: Parameters<StreetLive["traffic"]>[0], camera: SceneCamera, id: string | null | undefined, station: boolean) {
      if (!active || cut || camera.perspective || !(globalThis.navigator?.maxTouchPoints > 0) || !automaticPhone() || qualityChoice() !== "auto") {
        cancel();
        return live.traffic(cut, camera, id, station, again);
      }
      if (previous !== camera || selected !== id || stands !== station) {
        work = undefined;
        previous = camera; selected = id; stands = station;
      }
      begin();
      work ??= live.trafficSteps(2, undefined, camera, id, station, again);
      const start = performance.now(), before = spent;
      while (spent < allowance) {
        const part = work.next();
        spent = before + performance.now() - start;
        if (part.done) { cancel(); return part.value; }
      }
      again();
      return undefined;
    },
  };
}
