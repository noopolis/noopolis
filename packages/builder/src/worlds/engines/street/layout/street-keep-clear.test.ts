import { expect, test } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import type { RoadDrivers } from "./street-drive.ts";
import type { GridBody } from "./street-box-overlap.ts";
import { keepClear } from "./street-keep-clear.ts";
import type { ViewRoadRoute } from "./street-route-loops.ts";

const M = 1 / CITY_UNIT;
const line = (index: number, points: number[]): ViewRoadRoute => {
  const p = Float32Array.from(points), cumLen = Float32Array.of(0, Math.hypot(p[2]! - p[0]!, p[3]! - p[1]!));
  return { index, points: p, cumLen, length: cumLen[1]!, busy: 1, open: true, signals: [], minX: -500, maxX: 500, minZ: -500, maxZ: 500 };
};
const along = line(0, [-200 * M, 0, 200 * M, 0]), across = line(1, [0, -200 * M, 0, 200 * M]), routes = [along, across];
const car = (x: number, speed = 0): GridBody => ({ x: x * M, z: 0, prevX: x * M, prevZ: 0, cos: 1, sin: 0, prevCos: 1, prevSin: 0, long: 2.35 * M, wide: .9 * M, speed, hidden: false, turn: 7, passable: false, at: 0 });
const way = (bodies: GridBody[], closedAt: number | undefined, x = -14, now = 10) => {
  const drivers = { atTick: () => now, closedAt: () => closedAt, near: (px: number, pz: number, reach: number) => bodies.filter(b => Math.hypot(b.x - px, b.z - pz) < reach) } as unknown as RoadDrivers;
  return keepClear(drivers, along, routes, (200 + x) * M, 4.7 * M, d => [d - 200 * M, 0, 0, 0], M, .2, 1) * CITY_UNIT;
};

test("a driver waits before a crossing while a car stands just beyond it, and only around an accident", () => {
  // The other street crosses at 0: the car keeps its nose two metres off it.
  expect(way([car(5)], 0)).toBeCloseTo(14 - 2.35 - 2, 1);
  expect(way([car(5, 2)], 0)).toBe(Infinity);
  expect(way([car(25)], 0)).toBe(Infinity);
  expect(way([car(5)], undefined)).toBe(Infinity);
  expect(way([car(5)], 0, -14, 400)).toBe(Infinity);
  // In the crossing already, it leaves it.
  expect(way([car(5)], 0, -1)).toBe(Infinity);
});
