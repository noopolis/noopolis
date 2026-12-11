// The boats on a real map's canals at a moment of the session clock, as drawn vehicles: only once their routes are
// planned (the backdrop plans them while it idles) and their meshes are in, only those over the ground in view, and none
// from so far out that a boat would be a few pixels long.
import type { AxisView } from "../../../shared/layout/index.ts";
import { visibleGroundBounds } from "../../../shared/layout/index.ts";
import { materialRgb, type TrafficInstance } from "../../../shared/three/index.ts";
import { canalBoatPoses, plannedFleet } from "../layout/city-canal-boats.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { canalBoatMeshes } from "../three/canal-boat-meshes.ts";

const INK = materialRgb("#808080");
// Pixels a unit below which no boat draws (a tour boat is some eight units long), and how far past the view's edge one
// still draws.
const FROM_SCALE = 2, PAD = 6;

/** The canal boats to draw now, `seconds` into the session. */
export function canalBoatTraffic(map: CityMap | undefined, seconds: number, camera: AxisView): TrafficInstance[] {
  const fleet = map && plannedFleet(map);
  if (!fleet?.boats.length || camera.scale < FROM_SCALE) return [];
  const meshes = canalBoatMeshes();
  if (!meshes) return [];
  const [l, r, n, f] = visibleGroundBounds(camera, fleet.water, PAD), out: TrafficInstance[] = [];
  for (const boat of canalBoatPoses(fleet, seconds)) {
    const [x, , z] = boat.at;
    if (x < l || x > r || z < n || z > f) continue;
    out.push({ id: boat.id, mode: "boat", model: "boat", at: boat.at, heading: boat.heading,
      turn: [Math.cos(boat.heading), Math.sin(boat.heading)], scale: 1 / CITY_UNIT, step: 0, ink: INK, mesh: meshes[boat.model] });
  }
  return out;
}
