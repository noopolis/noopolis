import { qualityChoice, type WorkSteps } from "../../../core/index.ts";
import { automaticPhone } from "../../../shared/three/index.ts";
import type { SceneCamera } from "../../../shared/layout/index.ts";
import type { ScenePainter } from "../../../shared/view/index.ts";

// Let the new camera draw first. Divide the next set of live positions over the time left
// in successive pictures, without assuming that the display runs at a particular rate.
export function trafficSlices(update: (view: SceneCamera) => WorkSteps<void>, placed?: number) {
  let work: WorkSteps<void> | undefined, due = 0, last = -Infinity, interval = Infinity;
  return (view: SceneCamera, start: number, tick?: number) => {
    const gap = start - last;
    if (gap > 5) interval = Math.min(interval, gap);
    last = start;
    // Rebuilding a paused road outside its old bounds replays the last 40 road ticks.
    // Keep the drawn positions between ticks. A release always places the full view.
    if (start < due || (!work && tick !== undefined && tick === placed)) return;
    const end = start + Math.min(12, interval * .8);
    const stop = Math.min(end, performance.now() + 3);
    while (performance.now() < stop) {
      if (!work) { placed = tick; work = update(view); }
      if (work.next().done) {
        work = undefined;
        due = start + 100;
        break;
      }
    }
  };
}

// Observe touch movement without taking ownership of the gesture. A still finger, release
// or cancellation restores the complete city even when the simulation is paused.
export function touchView(space: HTMLElement | null, signal: AbortSignal, painter: ScenePainter, restore: () => void,
  update: (view: SceneCamera) => WorkSteps<void>) {
  const draw = painter.moveCamera;
  if (!space || !draw || !globalThis.navigator?.maxTouchPoints) return () => false;
  let timer: ReturnType<typeof setTimeout> | undefined, moving = false;
  let slices: ReturnType<typeof trafficSlices> | undefined;
  let released = false, pressed = false, previous: SceneCamera | undefined;
  const finish = (): void => {
    clearTimeout(timer);
    timer = slices = previous = undefined;
    pressed = false;
    if (!moving) return;
    moving = false;
    space.removeAttribute("data-touch-view");
    if (!signal.aborted) restore();
  };
  const wait = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(finish, ms);
  };
  const opts = { signal, capture: true, passive: true };
  const start = (e: PointerEvent) => {
    if (e.pointerType !== "touch" || (!timer && (!automaticPhone() || qualityChoice() !== "auto"))) return;
    pressed = e.type === "pointerdown" && !moving;
    released = false;
    wait(100);
  };
  space.addEventListener("pointerdown", start, opts);
  space.addEventListener("pointermove", start, opts);
  space.addEventListener("pointerup", () => {
    if (pressed) finish();
    else if (timer) { released = true; wait(45); }
  }, opts);
  // Restore as soon as the last finger or the coast stops. The timeout
  // still covers a lost release and an interrupted coast.
  space.addEventListener("noopolis-orbit-settled", finish, opts);
  space.addEventListener("pointercancel", finish, opts);
  signal.addEventListener("abort", finish, { once: true });
  let lastTick: number | undefined;
  return (camera: SceneCamera | undefined, tick?: number): boolean => {
    const before = lastTick;
    lastTick = tick;
    if (!timer) return false;
    if (!camera || camera.perspective?.viewer) { finish(); return false; }
    // A tap on a label must still reach the original button on release.
    if (pressed) return false;
    const now = performance.now();
    if (!draw(camera)) { finish(); return false; }
    if (!moving) space.setAttribute("data-touch-view", "");
    moving = true;
    if (released && previous && (camera.ox !== previous.ox || camera.oy !== previous.oy || camera.scale !== previous.scale)) wait(45);
    previous = camera;
    (slices ??= trafficSlices(update, before))(camera, now, tick);
    return true;
  };
}
