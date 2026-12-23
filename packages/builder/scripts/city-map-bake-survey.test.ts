import { expect, test } from "vitest";
import type { SurveyUse } from "../src/worlds/engines/street/layout/city-map-survey.ts";
import type { Point2 } from "../src/worlds/shared/layout/index.ts";
import { pointInRing } from "../src/worlds/engines/street/layout/city-map-plane.ts";
import { clearLanes } from "./city-map-bake-survey-trees.ts";
import { fillGaps } from "./city-map-bake-survey-gaps.ts";
import { AreaIndex, cutArea, cutLine } from "./city-map-bake-survey-geometry.ts";
import { paintLine, realPaint } from "./city-map-bake-survey-marks.ts";
import { placeObjects, type Placed } from "./city-map-bake-survey-objects.ts";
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

test("cars also stand where the photo shows them along a kerb without a parking area", () => {
  const covered = new AreaIndex<SurveyUse>(), seen = new AreaIndex<true>();
  covered.add([box(0, 100, -4, 0)], "walk");
  covered.add([box(0, 100, 0, 9)], "road");
  seen.add([box(30, 50, .1, 2.1)], true);
  const world = { kerbs: [kerb], covered, houses: new AreaIndex<true>(), spots: [], lines: [] };
  expect(parkCars(world).cars).toHaveLength(0);
  const { cars } = parkCars({ ...world, seen });
  expect(cars.length).toBeGreaterThan(2);
  for (const { at: [x] } of cars) expect(x > 30 && x < 50).toBe(true);
});

test("nothing is cut past the map's edge", () => {
  const grid = { size: 100, width: 150, depth: 100 }, seen: number[] = [];
  cutArea([box(90, 400, 10, 20)], grid, (column, row, [ring]) => ring!.forEach(([x, z]) => seen.push(column * 100 + x / 100, row * 100 + z / 100)));
  cutLine([[-50, 5], [400, 5]], grid, (column, _, line) => line.forEach(([x]) => seen.push(column * 100 + x / 100)));
  expect(Math.max(...seen)).toBe(150);
  expect(Math.min(...seen)).toBe(0);
});

test("a post measured on the carriageway stands behind the kerb", () => {
  const post = (z: number) => ({ layer: "as_mast", at: [50, z] as Point2, ring: [[50, z]] as Point2[], properties: {} });
  const { placed, left } = placeObjects([post(1.2), post(-2)], { kerbs: [kerb.line], houses: new AreaIndex<true>(), trees: [], furniture: [], driven: ([, z]) => z > 0 });
  expect(placed.map(({ at }) => at[1])).toEqual([expect.closeTo(-.55), -2]);
  expect(left).toEqual({ "mast moved off the road": 1 });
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

test("traced paint loses rails, kerb stones, lone specks, car parts and what shines in a tree", () => {
  const line = (...points: Point2[]) => ({ line: points, width: .12 }), letter = (x: number): Point2[] => box(x, x + .5, 2.6, 4.4);
  const lane = line([0, 2], [30, 2]), side = line([0, -18.4], [30, -18.4]), rails = [-.72, .72, -20.35, -18.89].map((z) => line([0, z], [30, z])), dashes = [50, 50.7, 51.4].map((x) => line([x, 4], [x + .5, 4]));
  const { lines, areas } = realPaint({ lines: [lane, side, ...rails, ...dashes, line([0, 9.2], [2, 9.2]), line([70, 4], [70.4, 4]), line([90, 4], [91, 4])], areas: [letter(10), letter(20), letter(60), box(12, 13, 2.6, 3.4)] }, {
    road: () => true, tree: ([x], reach) => Math.abs(x - 90) < reach || Math.abs(x - 20) < reach, track: ([x, z], reach) => [0, -20].map((at): Point2 => [x, at]).find(([, at]) => Math.abs(z - at) < reach),
    kerb: ([x, z], reach) => Math.abs(z - 9) < reach ? [x, 9] : undefined,
  });
  expect(lines).toEqual([lane, side, ...dashes]);
  expect(areas).toEqual([letter(10)]);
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

test("a hole in the surveyed street is filled with road between the map's pavements, under the survey's own areas", () => {
  // The survey stops at x 40 and goes on at x 60; the map's street runs through.
  const sides = (l: number, r: number) => ({ driven: [[box(l, r, 14, 24)]], raised: [[box(l, r, 10, 14)], [box(l, r, 24, 28)]] }), a = sides(0, 40), b = sides(60, 100);
  const { road, walk, kerbs, inRoad } = fillGaps({ width: 100, depth: 40, driven: [...a.driven, ...b.driven], raised: [...a.raised, ...b.raised],
    houses: [[box(45, 50, 27, 40)]], water: [], trees: [], kerbs: [], lanes: [{ line: [[0, 19], [100, 19]], half: 5, walk: 1.7 }] });
  expect([road.length, walk.length]).toEqual([1, 2]);
  const inside = (all: Point2[][][], p: Point2) => all.some(([outer, ...holes]) => pointInRing(p, outer!) && !holes.some((hole) => pointInRing(p, hole)));
  for (let x = 40.2; x < 60; x += .4) {
    for (const z of [14.4, 19, 23.6]) expect(inside(road, [x, z])).toBe(true);
    for (const z of [12.8, 25.2]) expect([inside(road, [x, z]), inside(walk, [x, z])]).toEqual([false, true]);
  }
  expect([inRoad([50, 19], 4), inRoad([50, 14.6], 1), inRoad([20, 19], 4), inRoad([50, 12], 0)]).toEqual([true, false, true, false]);
  // One kerb a side, with the pavement at its positive normal.
  expect(kerbs).toHaveLength(2);
  for (const line of kerbs) {
    const [x, z] = line[0]!, [u] = line.at(-1)!;
    expect(Math.abs(x - u)).toBeGreaterThan(15);
    expect(Math.min(Math.abs(z - 14), Math.abs(z - 24))).toBeLessThan(.3);
    expect(Math.sign(u - x)).toBe(z > 19 ? 1 : -1);
  }
});

test("a tree in a lane moves to the pavement beside it, apart from the next, or goes where none is near", () => {
  // A road from z 0 to z 30; its pavement north of it.
  const depth = ([, z]: Point2): number => Math.min(z, 30 - z), free = ([, z]: Point2): boolean => z < 0 && z > -3;
  const moved = clearLanes([[0, 2], [1, 2], [20, .3], [40, 15], [60, -1]], { inRoad: (p, deep) => depth(p) > deep, free });
  expect([...moved.keys()]).toEqual([0, 1, 3]);
  const [a, b] = [moved.get(0)!, moved.get(1)!];
  for (const p of [a, b]) expect([free(p), depth(p) <= -.5]).toEqual([true, true]);
  expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThanOrEqual(3);
  expect(moved.get(3)).toBeNull();
});

test("the map's pavement in front of a surveyed kerb is filled in as road", () => {
  // The real pavement ends at z 10, the map has 1.7 m more of it before its lane.
  const fill = (trees: Point2[], raised = [[box(0, 60, 5, 10)]], kerbs: Point2[][] = []) => fillGaps({ width: 60, depth: 30, driven: [], raised, houses: [], water: [], trees, kerbs, lanes: [{ line: [[0, 16.7], [60, 16.7]], half: 5, walk: 1.7 }] });
  const { road, walk, kerbs } = fill([]);
  expect(road.some(([outer]) => pointInRing([30, 10.8], outer!))).toBe(true);
  expect(walk.some(([outer]) => pointInRing([30, 10.8], outer!))).toBe(false);
  expect(kerbs.every((line) => line.every(([, z]) => z > 20))).toBe(true);
  // So is one that only a kerb's stones tell: the pavement at their positive normal lies away from the lane.
  for (const [line, filled] of [[[[60, 9.9], [0, 9.9]], true], [[[0, 9.9], [60, 9.9]], false]] as [Point2[], boolean][])
    expect(fill([], [], [line]).road.some(([outer]) => pointInRing([30, 10.8], outer!))).toBe(filled);
  // A tree shows that the survey left a piece of pavement out.
  expect(fill([[20, 10.9]]).walk.some(([outer]) => pointInRing([30, 10.8], outer!))).toBe(true);
});
