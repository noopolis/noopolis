import { StreetGraph } from "../../../shared/layout/street-paths-graph.ts";
import type { Point3 } from "./street-path-types.ts";
import type { CanalBelt } from "../../../shared/layout/city-layout-types.ts";

import { collectorZ } from "../../../shared/layout/canal-fabric.ts";
export { collectorZ } from "../../../shared/layout/canal-fabric.ts";
export const cycleOffset = .9;
const privateVehicles = ["car", "cart"] as const;
const collectorVehicles = ["car", "cart", "bus"] as const;
const cycling = { modes: ["bicycle"] };
const quaySide = (z: number, belt: CanalBelt) => Math.sign(z - belt.canals.reduce((nearest, canal) =>
  Math.abs(z - nearest.z) < Math.abs(z - canal.z) ? nearest : canal).z);

export function collectorBounds(belt: CanalBelt) {
  const first = belt.canals[0]!, last = belt.canals.at(-1)!;
  // A single reach has a terminal loop. The full belt circles both canal mouths.
  return belt.canals.length === 1
    ? { left: 0, right: first.crossings.at(-1)!, returnZ: collectorZ - 3.6 }
    : { left: first.left - 4.3, right: first.right + 4.3, returnZ: last.z + 23.6 };
}

export function canalRoads(center: StreetGraph, belt: CanalBelt): StreetGraph {
  const road = new StreetGraph(true, privateVehicles);
  const ring = collectorBounds(belt);
  for (const { from, to, surface, section } of center.edges) {
    if (surface === "bike-bridge" || surface === "tram-street") continue;
    if (surface === "quay") {
      const north = quaySide(from[2], belt) < 0;
      road.link(north ? from : to, north ? to : from, surface, section, { modes: privateVehicles });
    } else if (surface === "ring-road") {
      // The rectangular collector circulates clockwise around the bus station.
      const forward = from[2] === to[2] ? from[2] === collectorZ :
        (from[0] === ring.right) === (ring.returnZ > collectorZ);
      road.link(forward ? from : to, forward ? to : from, surface, section, { modes: collectorVehicles });
    } else {
      road.link(from, to, surface, section, { modes: privateVehicles });
      road.link(to, from, surface, section, { modes: privateVehicles });
    }
  }
  return road;
}

// Build after parking has split the road. Each new curb pin then connects to
// exactly the same position along the two-way cycle path on the water side.
export function canalCycleways(center: StreetGraph, road: StreetGraph, belt: CanalBelt): StreetGraph {
  const bike = new StreetGraph();
  for (const { from, to, surface, section } of center.edges) {
    if (surface === "bike-bridge" || surface === "tram-street")
      bike.link(from, to, surface, section, cycling);
  }
  for (const { from, to, surface, section } of road.edges) {
    if (surface !== "quay") {
      bike.link(from, to, surface, section, cycling);
      continue;
    }
    const offset = quaySide(from[2], belt) * cycleOffset;
    const a: Point3 = [from[0], from[1], from[2] - offset];
    const b: Point3 = [to[0], to[1], to[2] - offset];
    bike.link(a, b, "bike-path", section, cycling);
    bike.link(from, a, "quay", section, cycling);
    bike.link(to, b, "quay", section, cycling);
  }
  return bike;
}
