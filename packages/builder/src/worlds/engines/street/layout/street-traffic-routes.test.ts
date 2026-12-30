import assert from "node:assert/strict";
import { test } from "vitest";
import { visibleFlowVehicles, type ViewRoadRoute } from "./street-traffic-routes.ts";

const route: ViewRoadRoute = {
  index: 0, points: new Float32Array([0, 0, 400, 0]), cumLen: new Float32Array([0, 400]), length: 400,
  busy: 400, minX: 0, maxX: 400, minZ: 0, maxZ: 0, signals: [],
};
const place = (cars: number) => visibleFlowVehicles([route], route.length, [], "right", { car: cars }, {},
  [-10, 410, -10, 10], 7.25, 0.7, "modern", "landing");

test("a flow vehicle joining the road leaves every other vehicle where it was", () => {
  const before = new Map(place(5).map((car) => [car.id, car.at]));
  const after = place(6);
  assert.equal(after.length, 6);
  for (const car of after) {
    const was = before.get(car.id);
    if (was) assert.deepEqual(car.at, was, `${car.id} moved when the count changed`);
  }
});

test("an ambient car wrapping from an open route's end to its start fades out and in instead of jumping", () => {
  let previous: { at: readonly number[]; alpha: number } | undefined;
  for (let tick = 0; tick < 400; tick += 0.1) {
    const car = visibleFlowVehicles([route], route.length, [], "right", { car: 1 }, {}, [-10, 410, -10, 10], tick, 0.7, "modern", "landing")[0];
    const now = car && { at: car.at, alpha: car.alpha ?? 1 };
    if (previous && now && Math.abs((now.at[0] ?? 0) - (previous.at[0] ?? 0)) > 5)
      assert.ok(previous.alpha < 0.5 && now.alpha < 0.5, `jumped while drawn at ${previous.alpha} and ${now.alpha}`);
    previous = now;
  }
});
