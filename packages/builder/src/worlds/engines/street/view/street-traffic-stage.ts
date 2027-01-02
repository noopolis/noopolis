// A moving map can receive another clock tick while people for this picture are still
// being placed. Finish one consistent picture, then take only the newest animation tick.
import { inOneStep, qualityChoice, type WorkSteps } from "../../../core/index.ts";
import type { SceneCamera } from "../../../shared/layout/index.ts";
import { automaticPhone } from "../../../shared/three/index.ts";
import type { StreetLive } from "./street-live.ts";
import { trafficBlend, trafficSample } from "./street-traffic-blend.ts";
import type { DrawnTraffic } from "./street-walkers.ts";

const allowance = 12;
// On a distant map, allow the next set of positions to start before this motion ends.
// Keep about 85 ms for placement on a slower phone, in the same repaint queue as the map.
const placementInterval = 215, blendDuration = 300, minFrame = 17;
const empty: DrawnTraffic = { items: [], crowd: [], dots: null, drawnWalkers: 0, drawnDots: 0, drawnRobots: 0 };

// A label or layout refresh can ask the camera for the same view in a new object.
function sameView(a: SceneCamera | undefined, b: SceneCamera): boolean {
  return a === b || !!a && a.w === b.w && a.h === b.h && a.ox === b.ox && a.oy === b.oy && a.scale === b.scale &&
    a.right.every((x, i) => x === b.right[i]) && a.down.every((x, i) => x === b.down[i]);
}

export function trafficStage(live: StreetLive, again: () => void, signal: AbortSignal, repeat?: (view: SceneCamera, steady?: boolean) => void, refresh?: (view: SceneCamera, frame: DrawnTraffic) => void, ready?: () => boolean) {
  let work: WorkSteps<DrawnTraffic> | undefined;
  let shown: DrawnTraffic | undefined;
  let clock: number | undefined, spent = 0;
  let latest: (() => void) | undefined, wake = 0;
  let moved = false, resuming = false, playing = false, due = 0;
  let touchFrame: DrawnTraffic | undefined, previousFrame: DrawnTraffic | undefined, advance: (() => void) | undefined;
  const reset = () => { previousFrame = advance = undefined; due = 0; };
  const present = (view: SceneCamera, frame: DrawnTraffic): DrawnTraffic => {
    if (!playing || !refresh || !repeat || frame.people || view.scale > 8 || ready?.() === false) { reset(); return frame; }
    const from = previousFrame;
    reset();
    const target = previousFrame = trafficSample(frame);
    const mix = from && trafficBlend(from, target, view.scale);
    if (!mix) return frame;
    const start = performance.now();
    let last = start;
    due = start + placementInterval;
    advance = () => {
      const now = performance.now(), progress = Math.min(1, (now - start) / blendDuration);
      if (now - last >= minFrame || progress === 1) {
        refresh(view, mix(progress));
        repeat(view, true);
        last = now;
      }
      if (progress === 1) advance = undefined;
      else again();
    };
    again();
    // A faster placement can arrive before the blend ends. Start the next one
    // at the last displayed position, not at a target that never reached the screen.
    return previousFrame = mix(0);
  };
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
    reset();
    touchFrame = latest = undefined;
    if (wake) cancelAnimationFrame(wake);
    cancel();
  }, { once: true });
  return {
    get blending() { return !!advance; },
    // The drag sends discrete ticks, even on a running street. Remember only
    // positions that reached the display. A paused release still uses the exact tick.
    touched(frame: DrawnTraffic) {
      touchFrame = frame.dots?.ids && !frame.people ? trafficSample(frame) : undefined;
    },
    // A touch pan already put the new camera on screen. Its first complete
    // picture can finish over several paints, including on a paused street.
    moved() { reset(); moved = true; cancel(); },
    // A seek or stop always replaces an unfinished picture. No earlier animation can undo it.
    hold(next?: () => void): boolean {
      playing = !!next;
      if (!next) reset();
      if (next && advance && performance.now() < due) { latest = next; return true; }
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
      const afterMove = moved, released = touchFrame;
      touchFrame = undefined;
      moved = false;
      if (!active || cut || camera.perspective || !(globalThis.navigator?.maxTouchPoints > 0) || !automaticPhone() || qualityChoice() !== "auto") {
        reset(); previous = shown = undefined;
        cancel();
        return live.traffic(cut, camera, id, station, again);
      }
      const changed = !sameView(previous, camera);
      const restart = changed || selected !== id || stands !== station;
      // A label refresh at the same tick must not skip the rest of a pavement bend.
      if (opening || restart) reset();
      if (afterMove && !opening) previousFrame = released;
      if (!opening || restart) shown = undefined;
      previous = camera;
      if (requestedCamera && changed && !afterMove) {
        cancel();
        return live.traffic(cut, camera, id, station, again);
      }
      if (restart) work = undefined;
      resuming = afterMove || (resuming && !restart);
      selected = id; stands = station;
      // Use the ordinary repaint queue for both the full and intermediate views.
      // An asset arriving during motion must not trigger a second draw in the same frame.
      if (!work && advance && (performance.now() < due || latest)) {
        if (performance.now() >= due) cancel();
        advance();
        return;
      }
      begin();
      work ??= live.trafficSteps(2, undefined, camera, id, station, again);
      const start = performance.now(), before = spent;
      while (spent < allowance) {
        const part = work.next();
        spent = before + performance.now() - start;
        if (part.done) {
          // Restoring the full map includes newly visible tiles. Give it a fresh
          // frame if placement already used half of this frame's budget.
          if (resuming && !opening && spent >= allowance / 2) {
            work = inOneStep(() => part.value);
            break;
          }
          const direct = opening || (requestedCamera && restart && !resuming);
          cancel();
          if (opening) shown = part.value;
          return direct ? part.value : present(camera, part.value);
        }
      }
      // Keep using the last complete GPU buffers while the new street catches up.
      if (resuming && !opening) repeat?.(camera);
      else advance?.();
      again();
      // Until the first map is ready, keep painting it behind the last complete
      // traffic picture. The next batch continues with its original clock.
      return opening ? shown ?? empty : undefined;
    },
  };
}
