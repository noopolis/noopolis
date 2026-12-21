// A press that moves this far is a drag.
const DRAG_PX = 6;

// What the viewer's hands do to a playing tour: Escape stops it and keeps the camera where it is; a drag, the wheel or an
// arrow moves the camera and leaves the tour telling; a click on the world without a drag is swallowed, so it neither
// stops the tour nor opens what it hit.
export function bindTourInput(pane: HTMLElement, playing: () => boolean, stop: () => void, moved: () => void, signal: AbortSignal): void {
  const space = pane.querySelector(".orbit-space") ?? pane;
  const onWorld = (target: EventTarget | null): boolean => target instanceof Element && space.contains(target) &&
    !target.closest("button, a, input, select, textarea, [role=dialog], .city-story");
  let press: { x: number; y: number } | null = null, dragged = false;
  const opts = { capture: true, signal };
  window.addEventListener("pointerdown", (e) => { press = playing() && onWorld(e.target) ? { x: e.clientX, y: e.clientY } : null; dragged = false; }, opts);
  window.addEventListener("pointermove", (e) => {
    if (!press || !playing() || Math.hypot(e.clientX - press.x, e.clientY - press.y) < DRAG_PX) return;
    dragged = true;
    press = null;
    moved();
  }, opts);
  window.addEventListener("pointerup", () => { press = null; }, opts);
  window.addEventListener("click", (e) => {
    if (!playing() || dragged || !onWorld(e.target)) return;
    e.preventDefault();
    e.stopPropagation();
  }, opts);
  window.addEventListener("wheel", (e) => { if (playing() && onWorld(e.target)) moved(); }, { ...opts, passive: true });
  // Other keys (a pause, a speed) leave the tour as it is.
  window.addEventListener("keydown", (e) => {
    if (!playing()) return;
    if (e.key === "Escape") stop();
    else if (e.key.startsWith("Arrow")) moved();
  }, opts);
}
