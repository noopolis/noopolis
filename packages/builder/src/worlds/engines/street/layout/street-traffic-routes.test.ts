import assert from "node:assert/strict";
import { test } from "vitest";
import { flowSlot, visibleFlowVehicles, type ViewRoadRoute } from "./street-traffic-routes.ts";

const route: ViewRoadRoute = {
  index: 0, points: new Float32Array([0, 0, 400, 0]), cumLen: new Float32Array([0, 400]), length: 400,
  minX: 0, maxX: 400, minZ: 0, maxZ: 0, signals: [],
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

test("flow slots spread nearly evenly for any count", () => {
  for (const count of [3, 8, 21]) {
    const slots = Array.from({ length: count }, (_, k) => flowSlot(0.3, k)).sort((a, b) => a - b);
    const gaps = slots.map((slot, i) => (slots[i + 1] ?? slots[0]! + 1) - slot);
    assert.ok(Math.min(...gaps) > 0.3 / count, `smallest gap ${Math.min(...gaps)} for ${count}`);
  }
});
