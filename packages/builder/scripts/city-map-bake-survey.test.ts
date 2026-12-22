import { expect, test } from "vitest";
import type { SurveyUse } from "../src/worlds/engines/street/layout/city-map-survey.ts";
import type { Point2 } from "../src/worlds/shared/layout/index.ts";
import { AreaIndex } from "./city-map-bake-survey-geometry.ts";
import { paintLine } from "./city-map-bake-survey-marks.ts";
import type { Placed } from "./city-map-bake-survey-objects.ts";
import { fillRacks, parkCars } from "./city-map-bake-survey-parking.ts";
import { standStops, stopKerb } from "./city-map-bake-survey-stops.ts";
import { shiftWalks } from "./city-map-bake-survey-shift.ts";

const box = (l: number, r: number, n: number, f: number): Point2[] => [[l, n], [r, n], [r, f], [l, f]];
// A street along x: pavement north of z 0, a parking strip south of it, then the road.
function street(): AreaIndex<SurveyUse> {
  const covered = new AreaIndex<SurveyUse>();
  covered.add([box(0, 100, -4, 0)], "walk");
  covered.add([box(40, 46, -4, 0)], "driveway");
  covered.add([box(0, 100, 0, 2.2)], "parking");
  covered.add([box(0, 100, 2.2, 9)], "road");
  return covered;
}
const kerb: { rise: number; line: Point2[] } = { rise: 1, line: [[100, 0], [0, 0]] };
const parked = (lines: { points: Point2[][]; room: number }[] = []) =>
  parkCars({ kerbs: [kerb], covered: street(), houses: new AreaIndex<true>(), spots: [{ at: [20, 1], room: .2 }], lines });

test("cars stand along the parking strip, clear of a driveway, a post and one another", () => {
  const { cars } = parked();
  expect(cars.length).toBeGreaterThan(8);
  const xs = cars.map(({ at }) => at[0]).sort((a, b) => a - b);
  xs.slice(1).forEach((x, i) => expect(x - xs[i]!).toBeGreaterThan(4));
  for (const { at: [x, z] } of cars) {
    expect(z).toBeGreaterThan(.9);
    expect(z).toBeLessThan(1.2);
    expect(x < 38 || x > 48).toBe(true);
    expect(Math.abs(x - 20)).toBeGreaterThan(2.2);
  }
});

test("no car stands within a tram's way", () => {
  expect(parked([{ points: [[[0, 3], [100, 3]]], room: 1.45 }]).cars).toHaveLength(0);
});

test("a rack holds a bicycle only on a side that is free", () => {
  const racks = (): Placed[] => Array.from({ length: 40 }, (_, i): Placed => ({ kind: "rack", at: [i * 3, 5], yaw: 0, detail: 0 }));
  const free = racks(), blocked = racks();
  expect(fillRacks(free, () => true, () => {})).toBeGreaterThan(20);
  fillRacks(blocked, ([, z]) => z < 5, () => {});
  expect(blocked.some(({ detail }) => detail & 2)).toBe(true);
  expect(blocked.every(({ detail }) => !(detail & 1))).toBe(true);
});

test("a lane line is painted three metres in nine and an edge line through", () => {
  const line: Point2[] = [[0, 0], [10, 0], [27, 0]], area = (ring: Point2[]): number => Math.abs(ring.reduce((sum, p, i) => sum + p[0] * ring[(i + 1) % ring.length]![1] - ring[(i + 1) % ring.length]![0] * p[1], 0) / 2);
  const lane = paintLine(line, "1");
  expect(lane).toHaveLength(3);
  expect(lane.reduce((sum, ring) => sum + area(ring), 0)).toBeCloseTo(9 * .12);
  const edge = paintLine(line, "2");
  expect(edge).toHaveLength(1);
  expect(area(edge[0]!)).toBeCloseTo(27 * .12);
});

test("a sidewalk mapped on the road draws on the pavement on its own side", () => {
  const samples = shiftWalks([{ from: [0, 1.5], to: [100, 1.5], kind: "sidewalk" }], { covered: street(), houses: new AreaIndex<true>(), spots: [], roads: [[[0, 5.5], [100, 5.5]]] });
  for (const { at, shift } of samples.slice(5, -5)) {
    const z = at[1] + shift[1];
    expect(z).toBeLessThan(0);
    expect(z).toBeGreaterThan(-4);
  }
});

test("a stop on the road moves to the clear pavement at its kerb and its people with it", () => {
  const post: Point2 = [20, -1], wish = { key: "stop:a", shelter: false, at: [20, 1] as Point2, facing: [0, 1] as Point2, wait: [21, 1] as Point2 };
  const world = { covered: street(), clear: (p: Point2, room: number) => Math.hypot(p[0] - post[0], p[1] - post[1]) > .2 + room, passed: () => false };
  const { placed, keys, waits, left } = standStops([wish, { ...wish, key: "stop:far", at: [500, 500] }], world);
  expect(keys).toEqual(["stop:a"]);
  expect(left).toBe(0);
  const [{ at: [x, z] }] = placed as [Placed];
  expect(z).toBeLessThan(0);
  expect(Math.hypot(x - post[0], z - post[1])).toBeGreaterThan(.4);
  for (const { shift } of waits) expect(1 + shift[1]).toBeLessThan(0);
  for (const { at } of stopKerb(placed[0]!)) expect(at[1]).toBeGreaterThan(z);
});
