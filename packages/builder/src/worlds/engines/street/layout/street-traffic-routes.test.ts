import assert from "node:assert/strict";
import { test } from "vitest";
import { roadDrivers, SIM_STEP } from "./street-car-following.ts";
import { flowVehicleSteps, buildLegacyRoadRoutes, buildRoadRoutes, visibleFlowVehicles, type ViewRoadRoute } from "./street-traffic-routes.ts";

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

test("a street with a short hole in its mapping stays one route, and an old recording keeps its two", () => {
  const road = { nodes: "0,0,100,0,108,0,150,0,220,0", links: "0,1,2,3,3,4" };
  const { routes, totalLength, edgeRoute } = buildRoadRoutes(road, "right");
  assert.equal(routes.length, 1);
  assert.ok(Math.abs(totalLength - 220) < 2, `${totalLength} long`);
  const legacy = buildLegacyRoadRoutes(road, "right");
  assert.equal(legacy.routes.length, 2);
  assert.deepEqual([...legacy.edgeRoute], [0, 1, 1]);
  assert.deepEqual([...edgeRoute], [0, 0, 0, 0], "all original links and the new bridge belong to one route");
  assert.equal(buildRoadRoutes({ ...road, nodes: "0,0,100,0,130,0,150,0,220,0" }, "right").routes.length, 2, "a wide hole stays");
});

test("a cold road gives each complete physics step back to the view and can restart mid-warmup", () => {
  const drivers = roadDrivers();
  const cars = () => flowVehicleSteps([route], route.length, [], "right", { car: 6 }, {},
    [-10, 410, -10, 10], 43, .7, "modern", "landing", undefined, 1, undefined, drivers);
  const start = cars();
  assert.equal(start.next().done, false);
  assert.equal(drivers.atTick(), 3);
  assert.equal(start.next().done, false);
  assert.equal(drivers.atTick(), 3 + SIM_STEP);
  // A new camera abandons those steps. The next placements need the full warm-up.
  const next = cars();
  assert.equal(next.next().done, false);
  assert.equal(drivers.atTick(), 3);
  let result = next.next();
  while (!result.done) result = next.next();
  const whole = visibleFlowVehicles([route], route.length, [], "right", { car: 6 }, {},
    [-10, 410, -10, 10], 43, .7, "modern", "landing", undefined, 1, undefined, roadDrivers());
  assert.ok(whole.length > 0);
  assert.deepEqual(result.value.map(({ id, at }) => [id, at]), whole.map(({ id, at }) => [id, at]));
});
