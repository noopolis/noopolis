import assert from "node:assert/strict";
import { test } from "vitest";
import { bridgeArches, undersideAt } from "./city-bridge-arches.ts";
import { canalBoatPoses, canalFleet, hullsMeet, type CanalBoatPose } from "./city-canal-boats.ts";
import { hullOutline, Obstacles, poseAt } from "./city-canal-routes.ts";
import { cityMap } from "./city-map-data.ts";

const map = cityMap("amsterdam"), fleet = canalFleet(map), arches = bridgeArches(map, fleet.water);
const obstacles = (() => {
  const steps = Obstacles.of(map);
  for (let step = steps.next(); ; step = steps.next()) if (step.done) return step.value;
})();
// Moments spread over a long sail (the longest route's lap is some twenty minutes), a little apart from each other.
const moments = Array.from({ length: 160 }, (_, i) => i * 7.3);

test("tour boats and sloops sail most of the canals", () => {
  const tours = fleet.boats.filter((b) => b.model.startsWith("tour")).length;
  assert.ok(fleet.routes.length >= 30, fleet.routes.length + " routes");
  assert.ok(tours >= 20 && fleet.boats.length - tours >= 40, tours + " tour boats of " + fleet.boats.length);
});

test("every boat stays on open water, off the quays and houseboats, and passes under every bridge", () => {
  for (const seconds of moments)
    for (const boat of canalBoatPoses(fleet, seconds)) {
      const at: [number, number] = [boat.at[0], boat.at[2]], outline = hullOutline(at, boat.heading, boat.hull);
      for (const [x, z] of outline) {
        assert.ok(obstacles.open(x, z), boat.id + " (" + boat.model + ") leaves the water at " + seconds + " s");
        assert.ok(undersideAt(arches, x, z) >= boat.at[1] + boat.hull.height, boat.id + " hits a bridge at " + seconds + " s");
      }
    }
});

test("every place round every route keeps a hull on open water and under the bridges", () => {
  fleet.routes.forEach((route, r) => {
    for (let s = 0; s < route.total; s += 0.25) {
      const { at, heading } = poseAt(route, s);
      for (const [x, z] of hullOutline(at, heading, route.hull))
        assert.ok(obstacles.open(x, z) && undersideAt(arches, x, z) >= fleet.water + route.hull.height, "route " + r + " leaves the water at " + s.toFixed(2));
    }
  });
});

test("no two boats ever touch: they pass on opposite sides and keep their distance", () => {
  for (const seconds of moments) {
    const poses = canalBoatPoses(fleet, seconds), cells = new Map<number, CanalBoatPose[]>();
    const key = (x: number, z: number): number => Math.floor(x / 16) * 65536 + Math.floor(z / 16);
    for (const boat of poses) {
      const list = cells.get(key(boat.at[0], boat.at[2]));
      if (list) list.push(boat); else cells.set(key(boat.at[0], boat.at[2]), [boat]);
    }
    for (const boat of poses)
      for (let dx = -1; dx <= 1; dx++)
        for (let dz = -1; dz <= 1; dz++)
          for (const other of cells.get(key(boat.at[0] + dx * 16, boat.at[2] + dz * 16)) ?? []) {
            if (other.id <= boat.id) continue;
            assert.ok(!hullsMeet([boat.at[0], boat.at[2]], boat.heading, [other.at[0], other.at[2]], other.heading, boat.hull, other.hull),
              boat.id + " and " + other.id + " meet at " + seconds + " s");
          }
  }
});

test("where the boats are follows from the clock alone", () => {
  assert.deepEqual(canalBoatPoses(fleet, 4321.5), canalBoatPoses(fleet, 4321.5));
  const [a, b] = [canalBoatPoses(fleet, 100), canalBoatPoses(fleet, 101)];
  assert.ok(a.every((pose, i) => Math.hypot(pose.at[0] - b[i]!.at[0], pose.at[2] - b[i]!.at[2]) < 1.2), "a second moves a boat a metre or two");
  assert.ok(a.some((pose, i) => pose.at[0] !== b[i]!.at[0]), "the boats move");
});
