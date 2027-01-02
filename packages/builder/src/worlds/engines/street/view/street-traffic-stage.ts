// A moving map can receive another clock tick while people for this picture are still
// being placed. Finish one consistent picture, then take only the newest animation tick.
import { qualityChoice, type WorkSteps } from "../../../core/index.ts";
import type { SceneCamera } from "../../../shared/layout/index.ts";
import { automaticPhone } from "../../../shared/three/index.ts";
import type { StreetLive } from "./street-live.ts";
import type { DrawnTraffic } from "./street-walkers.ts";

const allowance = 12;
const empty: DrawnTraffic = { items: [], crowd: [], dots: null, drawnWalkers: 0, drawnDots: 0, drawnRobots: 0 };

// A label or layout refresh can ask the camera for the same view in a new object.
function sameView(a: SceneCamera | undefined, b: SceneCamera): boolean {
  return a === b || !!a && a.w === b.w && a.h === b.h && a.ox === b.ox && a.oy === b.oy && a.scale === b.scale &&
    a.right.every((x, i) => x === b.right[i]) && a.down.every((x, i) => x === b.down[i]);
}

export function trafficStage(live: StreetLive, again: () => void, signal: AbortSignal, repeat?: (view: SceneCamera) => void) {
  let work: WorkSteps<DrawnTraffic> | undefined;
  let shown: DrawnTraffic | undefined;
  let clock: number | undefined, spent = 0;
  let latest: (() => void) | undefined, wake = 0;
  let moved = false, resuming = false;
  let previous: SceneCamera | undefined, selected: string | null | undefined, stands = false;
  const begin = () => {
    const now = globalThis.document?.timeline?.currentTime;
    if (typeof now !== "number" || clock !== now) { clock = typeof now === "number" ? now : undefined; spent = 0; }
  };
  const cancel = () => {
    work = undefined;
    resuming = false;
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
    // A touch pan already put the new camera on screen. Its first complete
    // picture can finish over several paints, including on a paused street.
    moved() { moved = true; cancel(); },
    // A seek or stop always replaces an unfinished picture. No earlier animation can undo it.
    hold(next?: () => void): boolean {
      latest = undefined;
      if (wake) { cancelAnimationFrame(wake); wake = 0; }
      if (work && next) { latest = next; return true; }
      shown = undefined;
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
    draw(active: boolean, cut: Parameters<StreetLive["traffic"]>[0], camera: SceneCamera, id: string | null | undefined, station: boolean, requestedCamera = false, opening = false) {
      const afterMove = moved;
      moved = false;
      if (!active || cut || camera.perspective || !(globalThis.navigator?.maxTouchPoints > 0) || !automaticPhone() || qualityChoice() !== "auto") {
        previous = shown = undefined;
        cancel();
        return live.traffic(cut, camera, id, station, again);
      }
      const changed = !sameView(previous, camera);
      const restart = changed || selected !== id || stands !== station;
      if (!opening || restart) shown = undefined;
      previous = camera;
      if (requestedCamera && changed && !afterMove) {
        cancel();
        return live.traffic(cut, camera, id, station, again);
      }
      if (restart) work = undefined;
      resuming = afterMove || (resuming && !restart);
      selected = id; stands = station;
      begin();
      work ??= live.trafficSteps(2, undefined, camera, id, station, again);
      const start = performance.now(), before = spent;
      while (spent < allowance) {
        const part = work.next();
        spent = before + performance.now() - start;
        if (part.done) {
          cancel();
          if (opening) shown = part.value;
          return part.value;
        }
      }
      // Keep using the last complete GPU buffers while the new street catches up.
      if (resuming && !opening) repeat?.(camera);
      again();
      // Until the first map is ready, keep painting it behind the last complete
      // traffic picture. The next batch continues with its original clock.
      return opening ? shown ?? empty : undefined;
    },
  };
}
