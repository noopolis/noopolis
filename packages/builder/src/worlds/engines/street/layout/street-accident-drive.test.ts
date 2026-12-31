import { expect, test } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import { driveService, lanePose, POLICE_BODY, ready, resetServices, serviceGate, serviceLane, settleService, TOW_BODY } from "./street-accident-drive.ts";
import type { ObstacleBox } from "./street-accident-field.ts";
import { passingNudge } from "./street-accident-service.ts";
import type { RoadDrivers } from "./street-drive.ts";
import type { ViewRoadRoute } from "./street-route-loops.ts";
import { sampleRoadRoute } from "./street-traffic-routes.ts";
import { roadVehicleSize } from "../../../shared/layout/index.ts";

const M = 1 / CITY_UNIT;
const route: ViewRoadRoute = {
  index: 0, points: Float32Array.of(0, 0, 400 * M, 0), cumLen: Float32Array.of(0, 400 * M), length: 400 * M, busy: 1, open: true, signals: [], minX: 0, maxX: 400 * M, minZ: 0, maxZ: 0,
};
const corridor = { shift: -3 * M, in0: 100 * M, in1: 112 * M, out0: 140 * M, out1: 156 * M };
const lane = (body = POLICE_BODY, stop = 160) => serviceLane(route, 0, stop * M, corridor, body, "right", .2, undefined, undefined);
const box = (metre: number, half = 6, side = 0): ObstacleBox => {
  const p = lanePose({ ...lane(), lateral: new Float32Array(161) }, metre * M);
  return { kind: "transit", x: p.x, z: p.z + side * M, fx: 1, fz: 0, hl: half * M, hw: 1.25 * M };
};
/** Its place along the lane, metres, each tenth of a second. */
function drive(boxes: (t: number) => ObstacleBox[], plan: (t: number) => ReturnType<typeof lane>, seconds = 90) {
  const drivers = {} as RoadDrivers, places: number[] = [];
  for (let k = 0; k <= seconds * 10; k++) {
    const t = k / 10, now = driveService(drivers, "police", plan(t), 0, t, () => boxes(t), true)!;
    places.push(now.d * CITY_UNIT);
  }
  resetServices(drivers);
  return places;
}
const smooth = (places: number[]) => {
  let speed = (places[1]! - places[0]!) * 10;
  for (let k = 1; k < places.length; k++) {
    const now = (places[k]! - places[k - 1]!) * 10;
    expect(now).toBeGreaterThanOrEqual(0);
    expect(now - speed).toBeLessThan(.5);
    expect(speed - now).toBeLessThan(1);
    speed = now;
  }
};

test("a police car brakes behind a waiting bus, keeps room to swing out, goes on when the bus has gone and arrives", () => {
  const free = lane(), places = drive(t => t < 40 ? [box(80)] : [], () => free);
  smooth(places);
  expect(places[390]!).toBeLessThan(80 - 6 - 2.35 - 10);
  expect(places[390]!).toBeGreaterThan(40);
  expect(places.at(-1)!).toBeCloseTo(160, 1);
});

test("a car on the oncoming side holds it before it leaves its own lane", () => {
  const free = lane(), places = drive(t => t < 40 ? [box(130, 2.35, -3)] : [], () => free);
  smooth(places);
  expect(places[390]!).toBeLessThan(101);
  expect(places.at(-1)!).toBeCloseTo(160, 1);
});

test("a new plan never moves it, and a truck that comes too late stays late", () => {
  const first = lane(), second = serviceLane(route, 10 * M, 160 * M, { ...corridor, in0: 60 * M, in1: 72 * M }, POLICE_BODY, "right", .2, undefined, undefined);
  smooth(drive(() => [], t => t < 3 ? first : second));
  const drivers = {} as RoadDrivers, truck = lane(TOW_BODY);
  for (let t = 0; t <= 20; t += .5) driveService(drivers, "tow", truck, 0, t, () => [box(60)], true);
  expect(settleService(drivers, "tow", false, truck.stop, "pass")).toBe("pass");
  expect(settleService(drivers, "tow", true, truck.stop, "pass")).toBe("hold-rear");
  for (let t = 20; t <= 80; t += .5) driveService(drivers, "tow", truck, 0, t, () => [], true);
  expect(settleService(drivers, "tow", false, truck.stop, "pass")).toBe("hold-rear");
});

test("it waits in its own lane for a car that comes towards it beyond the wreck, and bars the lane behind that car", () => {
  const free = lane(), car = (t: number): ObstacleBox => ({ kind: "flow", x: (216 - 8 * t) * M, z: -3 * M, fx: -1, fz: 0, hl: 2.35 * M, hw: .95 * M });
  const places = drive(t => [car(t)], () => free);
  const met = places.findIndex((d, k) => Math.abs(d - (216 - .8 * k)) < 5);
  expect(met).toBeGreaterThan(0);
  expect(places[met]!).toBeLessThan(101);
  expect(places.at(-1)!).toBeCloseTo(160, 1);
  const near = { d: 60 * M, lane: free, moving: true, arrived: false };
  expect(serviceGate(near, [car(12)])).toHaveLength(1);
  // Cars that wait in its own lane beside the borrowed one are no second lane.
  expect(serviceGate(near, [{ ...car(11.5), z: -.1 * M, fx: 1 }])).toHaveLength(1);
  expect(serviceGate(near, [{ ...car(11.5), fx: 1 }])).toHaveLength(0);
});

test("a truck that waits somewhere else when it should load is late too, and the first answer stays", () => {
  const drivers = {} as RoadDrivers, truck = lane(TOW_BODY, 60);
  for (const id of ["near", "far"]) for (let t = 0; t <= 40; t += .5) driveService(drivers, id, truck, 0, t, () => [], true);
  expect(settleService(drivers, "far", true, 160 * M, "pass")).toBe("hold-rear");
  expect(settleService(drivers, "near", true, truck.stop, "pass")).toBe("pass");
  // A bus that stands there later no longer changes the plan of a truck that has loaded.
  expect(settleService(drivers, "near", true, 160 * M, "hold-rear")).toBe("pass");
});

test("a truck that stands ready keeps its plan when a tram passes before it is needed", () => {
  const drivers = {} as RoadDrivers, truck = lane(TOW_BODY);
  for (let t = 0; t <= 60; t += .5) driveService(drivers, "tow", truck, 0, t, () => [], true);
  expect(settleService(drivers, "tow", false, truck.stop, "pass")).toBe("pass");
  expect(settleService(drivers, "tow", false, 100 * M, "hold-rear")).toBe("pass");
  expect(settleService(drivers, "tow", true, 100 * M, "hold-rear")).toBe("pass");
});

test("it does not pull out while the nose of a long bus stands in the lane it borrows", () => {
  const out = 156, bus = (t: number): ObstacleBox => ({ kind: "flow", x: (out + 5 - Math.max(0, t - 30) * 8) * M, z: -3 * M, fx: -1, fz: 0, hl: 6 * M, hw: 1.25 * M });
  const free = lane(), places = drive(t => [bus(t)], () => free);
  for (const [k, d] of places.entries()) if (bus(k / 10).x > 101 * M) expect(d, `${k / 10} s`).toBeLessThan(101);
  expect(places.at(-1)!).toBeCloseTo(160, 1);
});

test("the bar stops a bus that leaves its stop at the kerb beside the borrowed lane", () => {
  const free = lane(), [bar] = serviceGate({ d: 60 * M, lane: free, moving: true, arrived: false }, []);
  const kerbBus = { z: -5.1 * M, hw: 1.25 * M };
  expect(Math.abs(bar!.z - kerbBus.z)).toBeLessThan(bar!.hw + kerbBus.hw);
  // A car in the next lane drives on.
  expect(Math.abs(bar!.z + 6 * M)).toBeGreaterThan(bar!.hw + .95 * M);
});

test("it hands over to an ordinary drive only once its last step is drawn to the end", () => {
  const drivers = {} as RoadDrivers, truck = lane(TOW_BODY);
  let steps = 0;
  for (let t = 0; t <= 60; t += .4) {
    const now = driveService(drivers, "tow", truck, 0, t, () => [], true)!, drawn = driveService(drivers, "tow", truck, 0, t - .2, () => [], false);
    if (now.arrived && now.moving) { steps++; expect(drawn!.d * CITY_UNIT).toBeLessThan(160); expect(ready(now)).toBe(false); }
    if (now.arrived && !now.moving) { expect(drawn!.d * CITY_UNIT).toBeCloseTo(160, 3); expect(ready(now)).toBe(true); }
  }
  expect(steps).toBe(1);
});

test("a car on its way to a crash steers smoothly round a parked car that stands in its lane", () => {
  const [x, , z] = sampleRoadRoute(route, 100 * M, "right", .2), wide = roadVehicleSize("car"), reach = wide.width * .5;
  const parked = [{ id: "p", mode: "car", parked: true, at: [x, 0, z + (2 * reach - .25) * M], heading: 0 }];
  let before = 0, most = 0;
  for (let m = 60; m <= 140; m += .5) {
    const lat = passingNudge(route, m * M, wide.length * .5, reach, "right", .2, undefined, parked) * CITY_UNIT;
    expect(Math.abs(lat - before)).toBeLessThan(.12);
    if (Math.abs(m - 100) < 4) expect(lat).toBeLessThan(-.25);
    most = Math.min(most, lat); before = lat;
  }
  expect(most).toBeGreaterThan(-1);
  expect(before).toBe(0);
});
