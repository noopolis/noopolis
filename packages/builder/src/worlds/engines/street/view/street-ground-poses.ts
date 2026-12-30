import { inFootprint, type Point2 } from "../../../shared/layout/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { groundSurfaceY } from "../layout/city-ground-level.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { nearestOnRing } from "../layout/city-map-plane.ts";
import { stoneFloor } from "../three/berlin-stone-models.ts";
import { surveyStep } from "../three/city-survey.ts";
import type { StreetPose } from "../three/street-movement.ts";

// Recorded outdoor routes can graze a facade. Seat the drawn body on the pavement side
// of that wall, keeping the simulation coordinates and indoor poses intact. On surveyed streets a walker first draws on
// the street's own pavement.
export function groundStreetPoses(poses: StreetPose[], map: CityMap): void {
  for (const pose of poses) {
    // A venue sets its own people exactly on its seats, stairs and passage floors, some of them under the terrain.
    if (pose.offstage || pose.inside || !pose.at || pose["placed"] === true) continue;
    if ((!pose.mode || pose.mode === "walk") && !pose.vehicleId && !pose["onboard"]) {
      const [dx, dz] = surveyStep(map.city, "walkShift", pose.at[0]!, pose.at[2]!);
      if (dx || dz) pose.at = [pose.at[0]! + dx, pose.at[1]!, pose.at[2]! + dz];
    }
    const [x = 0, y = 0, z = 0] = pose.at;
    if (map.hasTerrain && !pose.vehicleId && !pose["onboard"] && pose.posture !== "seated") {
      const ground = groundSurfaceY(map, x, z);
      // Keep stationary people on raised porches, stages or counters (>0.35 u above the drawn street).
      if (pose.moving || y - ground <= 0.35) pose.at = [x, ground, z];
    }
    if (pose.mode !== "walk" || !pose.moving || pose.vehicleId || pose["onboard"]) continue;
    const radius = .43 * (pose.scale ?? 1);
    for (const b of map.buildingsNear(x, z, radius)) {
      if (b.hidden || b.outline || b.shed || b.base + GROUND_Y > y + .1 || b.top + GROUND_Y < y) continue;
      let point: Point2 = [x, z];
      // At a concave corner, clearing one face can bring the shoulders against the next.
      for (let i = 0; i < 4; i++) {
        const inside = inFootprint(point, b.rings), edge = nearestOnRing(point, b.rings[0] ?? []);
        if (edge.distance >= (inside ? .65 : radius - .001)) break;
        const sign = inside ? -1 : 1;
        const nx = edge.distance ? sign * (point[0] - edge.at[0]) / edge.distance : edge.normal[0];
        const nz = edge.distance ? sign * (point[1] - edge.at[1]) / edge.distance : edge.normal[1];
        point = [edge.at[0] + nx * radius, edge.at[1] + nz * radius];
      }
      if (point[0] === x && point[1] === z) continue;
      pose.at = [point[0], map.hasTerrain ? groundSurfaceY(map, point[0], point[1]) : pose.at[1]!, point[1]];
      break;
    }
  }
  // Whoever crosses a stone landmark's porch or stairs stands on them, not in them.
  if (map.city === "berlin") for (const pose of poses) {
    if (pose.offstage || pose.inside || !pose.at || pose["placed"] === true || pose.vehicleId || pose["onboard"]) continue;
    const [x = 0, y = 0, z = 0] = pose.at, floor = stoneFloor(map.city, [x, z]);
    if (floor) pose.at = [x, y + floor, z];
  }
}
