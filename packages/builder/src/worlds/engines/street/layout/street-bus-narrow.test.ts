import assert from "node:assert/strict";
import { it } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import { busLineOnStreet } from "./city-bus-lines.ts";
import { PEOPLE_SCALE, ROAD_Y } from "./city-map-levels.ts";
import { packBusLines } from "./street-bus-lines.ts";
import { roadDrivers, SIM_STEP } from "./street-car-following.ts";
import type { Drive } from "./street-drive.ts";
import type { Point2 } from "./street-path-types.ts";
import { betweenSteps } from "./street-road-curves.ts";
import { buildRoadRoom } from "./street-road-room.ts";
import { appendRoadTrafficPoses, buildSessionRoadTraffic, roadClock, type RoadTrafficPose } from "./street-traffic-placement.ts";

const M = 1 / CITY_UNIT, LANE = .8;
/** A street east for 160 units and then south for 60, this wide from its middle to the kerb. */
const street = (half: number): string => [half * 100, 0, 0, 16000, 0, 0, 6000].join(",");
const there: Point2[] = [[2, LANE], [160 - LANE, LANE], [160 - LANE, 58]], back: Point2[] = [[160 + LANE, 58], [160 + LANE, -LANE], [2, -LANE]];
const none = { byProfile: {}, byCorridor: {}, through: { from: 0, every: 60, counts: { car: Array(16).fill(0) } } };
const city = (half: number, parked?: readonly [x: number, z: number]) => {
  const road = { nodes: "0,-900,50,-900", links: "0,1", halves: "4", busStreets: street(half) };
  const busLines = packBusLines(new Map([["line-bus", busLineOnStreet([...there, ...back, there[0]!], buildRoadRoom(road, "right", true)!.between)]]));
  const place = parked && { id: "a", label: "a", kind: "street" as const, at: [parked[0], ROAD_Y, parked[1]] as const, capacity: 1, spots: [[parked[0], ROAD_Y, parked[1], 0]] as const };
  const view = buildSessionRoadTraffic({ signals: [] as never, road: { ...road, busLines }, ...(place && { places: { a: place } }) } as never)!, clock = roadClock();
  return (t: number, buses: readonly RoadTrafficPose[]): RoadTrafficPose[] => {
    const now = clock({ renderTick: t, tickSeconds: 15, playbackSecondsPerTick: 15, flows: none });
    return appendRoadTrafficPoses(view, buses, { seed: "narrow", ...(place && { parkedAt: { a: { car: 1 } } }), ...now }, [-1e6, 1e6, -1e6, 1e6], now.tick, PEOPLE_SCALE, "city").filter((p) => p.mode === "bus");
  };
};
const bus = (id: string, x: number, z: number, heading: number, waiting = false): RoadTrafficPose => ({ id, mode: "bus", service: "line-bus", at: [x, ROAD_Y, z], heading, scale: PEOPLE_SCALE, waiting });
/** The timetable's place after this many metres along the bare way there, square round the corner. */
const planned = (metres: number): readonly [number, number, number] => { const d = 2 + metres * M, on = d - (160 - LANE); return on < 0 ? [d, LANE, 0] : [160 - LANE, Math.min(58, LANE + on), Math.PI / 2]; };
/** Metres the worst wheel stands outside the street. */
const outside = (p: RoadTrafficPose, half: number): number => Math.max(...[[3.5, 1.2], [3.5, -1.2], [-2.7, 1.2], [-2.7, -1.2]].map(([along, across]) => {
  const h = p.heading!, x = p.at![0]! + (Math.cos(h) * along! - Math.sin(h) * across!) * M, z = p.at![2]! + (Math.sin(h) * along! + Math.cos(h) * across!) * M;
  return (Math.min(Math.hypot(x - Math.max(0, Math.min(160, x)), z), Math.hypot(x - 160, z - Math.max(0, Math.min(60, z)))) - half) / M;
}));

it("a bus waits before a street that a parked car closes and passes one that leaves it room, never over the pavement", () => {
  for (const [half, kerb, passes] of [[1.2, .1, false], [1.9, 1.4, true]] as const) {
    const at = city(half, [80, kerb]);
    let worst = -Infinity, far = 0;
    for (let j = 0; j <= 60 * 15; j++) {
      const s = j / 15, [p] = at(s / 15, [bus("line-bus/1", ...planned(100 + 8 * s))]);
      worst = Math.max(worst, outside(p!, half)); far = p!.at![0]!;
    }
    assert.ok(worst < .3, `a wheel stands ${worst.toFixed(2)} m on the pavement`);
    assert.equal(far > 100, passes, `it stands at ${far.toFixed(1)}, the car at 80`);
  }
});

it("a bus drives round a corner on its street, also between two steps of the driver", () => {
  const at = city(1.2);
  let worst = -Infinity, turned = false;
  for (let j = 0; j <= 30 * 60; j++) {
    const s = j / 60, [p] = at(s / 15, [bus("line-bus/1", ...planned(280 + 7 * s))]);
    worst = Math.max(worst, outside(p!, 1.2)); turned ||= Math.sin(p!.heading!) > .99;
  }
  assert.ok(turned && worst < .3, `a wheel stands ${worst.toFixed(2)} m on the pavement`);
});

it("buses that end at one stop queue one behind the other back round the corner", () => {
  const at = city(1.6), poses = at(0, [1, 2, 3].map((n) => bus(`line-bus/${n}`, 160 - LANE, 6, Math.PI / 2, true)));
  for (const p of poses) assert.ok(outside(p, 1.6) < .3, `${p.id} stands ${outside(p, 1.6).toFixed(2)} m on the pavement`);
  for (const [i, a] of poses.entries()) for (const b of poses.slice(0, i)) assert.ok(Math.hypot(a.at![0]! - b.at![0]!, a.at![2]! - b.at![2]!) > 5 * M, `${a.id} stands in ${b.id}`);
  assert.ok(poses.some((p) => Math.cos(p.heading!) > .9), "nobody stands before the corner");
});

const drive = (over: Partial<Drive> = {}): Drive => ({
  id: "a", place: 20, length: 400, pace: 1, long: 1.3, wide: .55, metre: .3, tickSeconds: 15, open: false, freeFlow: true,
  at: (d) => [d, 0, 0, 0], red: () => Infinity, ...over,
});

it("a car that finds its place in the last silent step after a jump is drawn from the first picture on", () => {
  const cars = roadDrivers();
  cars.begin(10, false, true); cars.enter(drive(), 20, true);
  cars.begin(10 + SIM_STEP, false, true); cars.drive(drive());
  cars.interp(10.1);
  assert.equal(cars.drive(drive())!.hidden, false);
  cars.begin(10 + 2 * SIM_STEP); cars.drive(drive()); cars.interp(10.6);
  assert.equal(cars.drive(drive())!.hidden, false);
});

it("between two steps a car turns along a curve, not sideways", () => {
  const car = { prevX: 0, prevZ: 0, prevCos: 1, prevSin: 0, x: 2, z: 2, cos: 0, sin: 1 };
  for (let f = .05; f < 1; f += .05) {
    const [x, z, h] = betweenSteps(car, f), [X, Z] = betweenSteps(car, f + .01), way = Math.hypot(X - x, Z - z);
    assert.ok(Math.abs(-(X - x) * Math.sin(h) + (Z - z) * Math.cos(h)) < .12 * way, `it slides at ${f.toFixed(2)}`);
  }
  assert.deepEqual(betweenSteps(car, 0).map((v) => Math.round(v * 100)), [0, 0, 0]);
  assert.deepEqual(betweenSteps(car, 1).map((v) => Math.round(v * 100)), [200, 200, 157]);
});
