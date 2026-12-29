// The measured site of the Doral air view: no tree stands in a house or on a car, no two cars share ground.
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const METRES = 2.4;
type Point = readonly [number, number];
const site = JSON.parse(readFileSync(new URL("../../../../public/doral-scene/lidar-site.json", import.meta.url), "utf8")) as {
  trees: number[]; treeStride: number; cars: number[]; carKinds: number[]; bays: number[]; roofPolys: { ring10: number[] }[];
};
const rows = (flat: readonly number[], stride: number): number[][] =>
  Array.from({ length: flat.length / stride }, (_, i) => flat.slice(i * stride, (i + 1) * stride));
const trees = rows(site.trees, site.treeStride).map(([x, z]): Point => [x! / 10, z! / 10]);
const houses = site.roofPolys.map((roof) => rows(roof.ring10, 2).map(([x, z]): Point => [x! / 10, z! / 10]));
// Half length and half width of a sedan, SUV, van and coach (scripts/build-doral-parked-cars.ts), the picture's own cars first.
const HALF = [[2.45, 0.92], [2.8, 1.05], [2.95, 1.05], [6, 1.28]] as const;
const standing = [...rows(site.cars, 6).map(([x, z, heading], i) => [x!, z!, heading!, site.carKinds[i]!]), ...rows(site.bays, 4).filter((bay) => bay[3]! > 0 && bay[3]! < 5)];
const cars = standing.map(([x, z, heading, kind]) => {
  const [long, wide] = HALF[kind! - 1]!;
  const a = heading! * Math.PI / 180, ahead = [Math.sin(a), Math.cos(a)] as const;
  return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([l, w]): Point => [
    x! / 100 + (l! * long * ahead[0] - w! * wide * ahead[1]) / METRES, z! / 100 + (l! * long * ahead[1] + w! * wide * ahead[0]) / METRES]);
});

function inside([x, z]: Point, ring: readonly Point[]): boolean {
  return ring.reduce((odd, [ax, az], i) => {
    const [bx, bz] = ring.at(i - 1)!;
    return (az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax ? !odd : odd;
  }, false);
}
const apart = (a: readonly Point[], b: readonly Point[]): boolean => [a, b].some((shape) => shape.some(([x, z], i) => {
  const [px, pz] = shape.at(i - 1)!, along = (ring: readonly Point[]): number[] => ring.map(([qx, qz]) => qx * (z - pz) - qz * (x - px));
  return Math.max(...along(a)) <= Math.min(...along(b)) || Math.max(...along(b)) <= Math.min(...along(a));
}));

test("no tree stands in a house or on a parked car", () => {
  expect(trees.length).toBeGreaterThan(1500);
  expect(trees.filter((tree) => [...houses, ...cars].some((ring) => inside(tree, ring)))).toEqual([]);
});

test("parked cars share no ground with each other or with a house", () => {
  expect(cars.length).toBeGreaterThan(600);
  expect(cars.filter((car, i) => cars.slice(0, i).some((other) => !apart(car, other)))).toEqual([]);
  expect(cars.filter((car) => houses.some((house) => car.some((corner) => inside(corner, house))))).toEqual([]);
});
