// The boats on a real map's canals at a moment of the session clock, as drawn vehicles: only once their routes are
// planned and their meshes are in, only those over the ground in view, and none from so far out that a boat would be a
// few pixels long. The routes are planned in the browser's idle time between frames, so they take nothing from a frame
// or from the tiles streaming in.
import type { AxisView } from "../../../shared/layout/index.ts";
import { visibleGroundBounds } from "../../../shared/layout/index.ts";
import { materialRgb, type TrafficInstance } from "../../../shared/three/index.ts";
import { canalBoatPoses, planFleetStep, plannedFleet } from "../layout/city-canal-boats.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { canalBoatMeshes } from "../three/canal-boat-meshes.ts";

const INK = materialRgb("#808080");
// Pixels a unit below which no boat draws (a tour boat is some eight units long), and how far past the view's edge one
// still draws.
const FROM_SCALE = 2, PAD = 6;
// The idle time a planning step needs left (a step takes a few milliseconds), and the wait between tries without
// requestIdleCallback.
const STEP_ROOM = 6, RETRY = 50;
const planning = new WeakSet<CityMap>();

// Plans the map's boats in idle time, a step at a time.
function planWhenIdle(map: CityMap): void {
  if (planning.has(map)) return;
  planning.add(map);
  const idle = globalThis.requestIdleCallback?.bind(globalThis);
  const run = (left: () => number): void => {
    while (left() > STEP_ROOM) if (planFleetStep(map)) return;
    later();
  };
  const later = (): void => {
    if (idle) idle((deadline) => run(() => deadline.timeRemaining()));
    else globalThis.setTimeout(() => { const until = globalThis.performance.now() + 8; run(() => until - globalThis.performance.now()); }, RETRY);
  };
  later();
}

/** The canal boats to draw now, `seconds` into the session. */
export function canalBoatTraffic(map: CityMap | undefined, seconds: number, camera: AxisView): TrafficInstance[] {
  if (!map) return [];
  const fleet = plannedFleet(map);
  if (!fleet) planWhenIdle(map);
  if (!fleet?.boats.length || camera.scale < FROM_SCALE) return [];
  const meshes = canalBoatMeshes();
  if (!meshes) return [];
  const [l, r, n, f] = visibleGroundBounds(camera, fleet.water, PAD), out: TrafficInstance[] = [];
  for (const boat of canalBoatPoses(fleet, seconds)) {
    const [x, , z] = boat.at;
    if (x < l || x > r || z < n || z > f) continue;
    const riderCount = boat.model === "sloep" ? 4 : boat.model === "sloep-wood" ? 3 : 0;
    out.push({ id: boat.id, mode: "boat", model: "boat", at: boat.at, heading: boat.heading,
      ...(riderCount && { fleet: { pose: { id: boat.id, riderCount } } }),
      turn: [Math.cos(boat.heading), Math.sin(boat.heading)], scale: 1 / CITY_UNIT, step: 0, ink: INK, mesh: meshes[boat.model] });
  }
  return out;
}
