// @ts-nocheck
import { vehicleDescription, vehicleNames } from "../layout/vehicle-inspection.ts";

export function streetTooltip(space, signal, project, vehicleAt, buildingAt, dressing) {
  const tip = document.createElement("output"), names = vehicleNames(project, null, dressing);
  tip.className = "city-tip";
  tip.hidden = true;
  space.append(tip);
  let at, base, requested = 0, previous = 0, moved = false;
  function update() {
    requested = 0;
    if (!at) return;
    previous = performance.now();
    const car = vehicleAt(at.x, at.y);
    const item = car && vehicleDescription(car, names);
    const text = item ? [item.name, !car.service && item.kind, item.activity].filter(Boolean).join(" · ") : (base ??= buildingAt(at.x, at.y));
    const changed = text !== tip.textContent;
    if (changed) tip.textContent = text;
    if (car) tip.dataset.vehicle = car.vehicleId;
    else if (tip.dataset.vehicle) delete tip.dataset.vehicle;
    tip.hidden = !text;
    if (text && (changed || moved)) {
      tip.style.left = Math.max(4, Math.min(space.clientWidth - tip.offsetWidth - 4, at.x + 12)) + "px";
      tip.style.top = Math.max(0, at.y - tip.offsetHeight - 5) + "px";
    }
    moved = false;
  }
  function hide() { at = null; base = undefined; tip.hidden = true; cancelAnimationFrame(requested); requested = 0; }
  space.addEventListener("pointerdown", hide, { signal });
  space.addEventListener("pointermove", event => {
    if (event.buttons || event.pointerType === "touch" || event.target.closest("button")) { hide(); return; }
    const rect = space.getBoundingClientRect();
    at = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    base = undefined; moved = true;
    if (!requested) requested = requestAnimationFrame(update);
  }, { signal });
  space.addEventListener("pointerleave", hide, { signal });
  signal.addEventListener("abort", () => { hide(); tip.remove(); }, { once: true });
  return { hide, showAt(x, y) { at = { x, y }; base = undefined; moved = true; update(); }, refresh(cameraChanged) {
    if (!at || requested) return;
    if (cameraChanged) base = undefined;
    if (performance.now() - previous >= 140) requested = requestAnimationFrame(update);
  } };
}
