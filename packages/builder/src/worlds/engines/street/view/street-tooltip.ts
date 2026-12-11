import type { Society } from "@noopolis/model";
import { count } from "@noopolis/ui";
import type { WorldDressing } from "../../../core/index.ts";
import type { SceneCamera, Sightline } from "../../../shared/layout/index.ts";
import { placeAt, type PickOverlay } from "../../../shared/view/index.ts";
import type { DrawnStreetScene } from "../three/street-drawing.ts";
import type { StreetMapVisits } from "./street-map-visits.ts";
import { vehicleDescription, type VehicleState } from "../layout/vehicle-inspection.ts";
import type { StreetActor } from "../three/street-vehicle-picking.ts";
import { streetVehicleNames } from "./street-names.ts";

// A body the picker hit that is a vehicle: it has a travel mode.
const isVehicle = (actor: StreetActor): actor is StreetActor & VehicleState => typeof actor.mode === "string";

/** What the tooltip says over a point of the street: a stop, a place and who is in it, or a map building. */
export function placeTip(city: DrawnStreetScene, visits: StreetMapVisits, camera: SceneCamera, x: number, y: number,
  overlay: PickOverlay | null | undefined, sightline?: Sightline): string {
  const id = placeAt(city.mesh, camera, x, y, overlay, sightline), stop = id ? city.transit?.stations.get(id) : undefined;
  if (stop) return stop.name;
  const b = id ? city.buildings.get(id) : undefined;
  if (!b) return id ? "" : visits.title(camera, x, y) ?? "";
  return b.name + " · " + (b.unitSites.length > 1 ? count(b.unitSites.length, "household") : count(b.members.length, "agent"));
}

export interface StreetTooltip {
  hide(): void;
  showAt(x: number, y: number): void;
  refresh(cameraChanged?: boolean): void;
}

export function streetTooltip(space: HTMLElement, signal: AbortSignal, project: Society,
  vehicleAt: (x: number, y: number) => StreetActor | null, buildingAt: (x: number, y: number) => string,
  dressing: WorldDressing): StreetTooltip {
  const tip = document.createElement("output"), names = streetVehicleNames(project, dressing);
  tip.className = "city-tip";
  tip.hidden = true;
  space.append(tip);
  let at: { x: number; y: number } | null | undefined, base: string | undefined, requested = 0, previous = 0, moved = false;
  function update(): void {
    requested = 0;
    if (!at) return;
    previous = performance.now();
    const found = vehicleAt(at.x, at.y);
    const car = found && isVehicle(found) ? found : null;
    const item = car && vehicleDescription(car, names);
    const text = car && item ? [item.name, !car.service && item.kind, item.activity].filter(Boolean).join(" · ") : (base ??= buildingAt(at.x, at.y));
    const changed = text !== tip.textContent;
    if (changed) tip.textContent = text;
    if (car) tip.dataset["vehicle"] = car.vehicleId ?? "";
    else if (tip.dataset["vehicle"]) delete tip.dataset["vehicle"];
    tip.hidden = !text;
    if (text && (changed || moved)) {
      tip.style.left = Math.max(4, Math.min(space.clientWidth - tip.offsetWidth - 4, at.x + 12)) + "px";
      tip.style.top = Math.max(0, at.y - tip.offsetHeight - 5) + "px";
    }
    moved = false;
  }
  function hide(): void { at = null; base = undefined; tip.hidden = true; cancelAnimationFrame(requested); requested = 0; }
  space.addEventListener("pointerdown", hide, { signal });
  space.addEventListener("pointermove", event => {
    if (event.buttons || event.pointerType === "touch" || (event.target instanceof Element && event.target.closest("button"))) { hide(); return; }
    const rect = space.getBoundingClientRect();
    at = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    base = undefined; moved = true;
    if (!requested) requested = requestAnimationFrame(update);
  }, { signal });
  space.addEventListener("pointerleave", hide, { signal });
  signal.addEventListener("abort", () => { hide(); tip.remove(); }, { once: true });
  return { hide, showAt(x: number, y: number): void { at = { x, y }; base = undefined; moved = true; update(); }, refresh(cameraChanged?: boolean): void {
    if (!at || requested) return;
    if (cameraChanged) base = undefined;
    if (performance.now() - previous >= 140) requested = requestAnimationFrame(update);
  } };
}
