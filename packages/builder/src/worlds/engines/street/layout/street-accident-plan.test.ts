import assert from "node:assert/strict";
import { it } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import { crashPose } from "../../../shared/layout/index.ts";
import type { AccidentRates } from "./city-accidents.ts";
import { planAccidents, roadCarBody, streetsKm2, type AccidentStreets, type PlannedAccident } from "./street-accident-plan.ts";
import { flowCars, flowPlace } from "./street-flow-cars.ts";
import type { SessionTrafficSignalMeta } from "./city-traffic-lower.ts";
import { buildSessionRoadTraffic } from "./street-traffic-placement.ts";

// A town of streets on a grid, 50 units apart, with lights at every second corner and cars parked along one street.
const wide = 7, step = 50, nodes: number[] = [], links: number[] = [], signalNodes: Record<number, number> = {};
const signals: SessionTrafficSignalMeta[] = [];
for (let i = 0; i < wide; i++) for (let k = 0; k < wide; k++) {
  const n = i * wide + k;
  nodes.push(i * step, k * step);
  if (k + 1 < wide) links.push(n, n + 1, n + 1, n);
  if (i + 1 < wide) links.push(n, n + wide, n + wide, n);
  if ((i + k) % 2) continue;
  signalNodes[n] = signals.length;
  signals.push({ id: `s${n}`, node: n, at: [i * step, 0, k * step], poleAt: [i * step + 1.6, 0, k * step + 1.6], heading: 0, cycleTicks: 60, openTicks: 30, offsetTicks: n * 7 % 60 });
}
const view = buildSessionRoadTraffic({ driveSide: "right", signals, road: { nodes: nodes.join(","), links: links.join(","), signalNodes },
  places: { bays: { id: "bays", label: "Bays", capacity: 20, kind: "street", at: [100, 0, 100], spots: Array.from({ length: 20 }, (_, k) => [102.1, 0, 105 + k * 2 + Math.floor(k / 10) * 25, Math.PI / 2] as [number, number, number, number]) } } })!;
const rates: AccidentRates = { perYear: 365 * 10, areaKm2: streetsKm2(view), source: { title: "a town for this test", url: "https://example.com", year: 2024 } };
const streets: AccidentStreets = { view, rates, seed: "town", scale: .7, tickSeconds: 1, out: () => ({ car: 60, van: 10, taxi: 10 }), parked: () => ({ bays: { car: 20 } }) };
const days = [0, 1, 2, 3, 4, 5].map((day) => planAccidents(streets, day)), all = days.flat();

it("plans the accidents the table asks for, of several kinds, each at its day", () => {
  assert.ok(Math.abs(all.length / 60 - 1) < .25, `${all.length} accidents in six days for 60`);
  assert.ok(new Set(all.map(({ kind }) => kind)).size >= 4, [...new Set(all.map(({ kind }) => kind))].join(", "));
  days.forEach((list, day) => { for (const { tick } of list) assert.ok(tick > day * 86400 - 1000 && tick < (day + 1) * 86400 + 1000); });
});

it("takes cars that are on the road, where they are, and only one accident a car and day", () => {
  for (const list of days) { const ids = list.flatMap(({ cars }) => cars); assert.equal(new Set(ids).size, ids.length); }
  for (const { cars, tick, at, input } of all) {
    const flow = flowCars(view, streets.out(tick), streets.seed, streets.scale, 1);
    cars.forEach((id, i) => {
      const [x, z] = input.cars[i]!.at, car = flow.find((one) => one.id === id);
      if (!car) return void assert.match(id, /^parked\/bays\//);
      const place = flowPlace(car, tick, view, streets.scale);
      assert.ok(Math.hypot(at[0] + x / CITY_UNIT - place.x, at[1] + z / CITY_UNIT - place.z) < .01, `${id} starts from where it drives`);
    });
  }
});

it("every accident is a real blow within three seconds of the mistake, and all cars come to rest", () => {
  const bent = (one: PlannedAccident): number => Math.max(...one.crash.cars.flatMap(({ wreck }) => [...wreck.crush]));
  for (const one of all) {
    assert.ok(one.contact > one.tick && one.contact - one.tick < 3, `${one.kind}: ${one.contact - one.tick}`);
    assert.ok(bent(one) > 0 && bent(one) < 1, `${one.kind} dent ${bent(one)}`);
    assert.ok(one.crash.cars[0]!.hit < Infinity && one.crash.rest < 12);
    one.input.cars.forEach((car, i) => { const { x, z } = crashPose(one.crash, i, 0); assert.ok(Math.hypot(x - car.at[0], z - car.at[1]) < .2); });
  }
});

it("the same seed gives the same accidents again", () => {
  assert.deepEqual(planAccidents(streets, 2), days[2]);
  assert.notDeepEqual(planAccidents({ ...streets, seed: "other" }, 2).map(({ tick }) => tick), days[2]!.map(({ tick }) => tick));
});

it("empty streets have no accidents", () => { assert.deepEqual(planAccidents({ ...streets, out: () => ({}) }, 0), []); });

it("a body in a crash has the size of the vehicle in the traffic", () => { assert.ok(roadCarBody("van").nose > roadCarBody("car").nose); });
