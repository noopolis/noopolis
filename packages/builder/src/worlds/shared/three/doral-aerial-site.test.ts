// The measured site of the Doral air view: no tree stands in a house or on a car, no two cars share ground.
import { readFileSync } from "node:fs";
import { DORAL_PLACEMENTS } from "./doral-entrance-placements.ts";
import { buildAerialHouses } from "./doral-aerial-buildings.ts";
import { buildBroadleafProto } from "./doral-aerial-geo.ts";
import { treeShadeOpacity } from "./doral-aerial-layer.ts";
import { inTennisCourt } from "./doral-air-trees.ts";
import { bayLines } from "./doral-parked-cars.ts";
import { expect, test } from "vitest";

const METRES = 2.4;
type Point = readonly [number, number];
const site = JSON.parse(readFileSync(new URL("../../../../public/doral-scene/lidar-site.json", import.meta.url), "utf8")) as {
  lamps: number[]; trees: number[]; treeStride: number; cars: number[]; carKinds: number[]; bays: number[]; roofPolys: { idx: number; ring10: number[] }[];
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

test("the ambulance, carts and gate walls have clear footprints", () => {
  const posts = rows(site.lamps, 2).map(([x, z]): Point => [x! / 10, z! / 10]);
  const clear = (x: number, z: number, angle: number, length: number, width: number) => {
    const c = Math.cos(angle), s = Math.sin(angle);
    const hits = [...trees, ...posts].filter(([u, v]) => {
      const along = (u - x) * c + (v - z) * s, across = (v - z) * c - (u - x) * s;
      return Math.abs(along) * METRES < length / 2 + .12 && Math.abs(across) * METRES < width / 2 + .12;
    });
    expect(hits).toEqual([]);
  };
  clear(-99.3, 86.2, -2.19, 5, 1.9);
  for (const offset of [-19.5, 10.5])
    clear(-94 - Math.sin(-2.36) * offset / METRES, 86 + Math.cos(-2.36) * offset / METRES, -2.36, 1.2, 7.5);
  for (let i = 0; i < 6; i++) clear(-204 - i * 1.45, -10 - i * .85, -.68, 2.3, 1.1);
  for (const { part, pos, crownOnly } of DORAL_PLACEMENTS) if (!crownOnly && part.includes("palm"))
    expect(houses.some(ring => inside([pos[0] / METRES - 151.5, pos[2] / METRES - 13.5], ring))).toBe(false);
});

test("every white stripe is inside its own paved bay", () => {
  const bay = bayLines(), points = bay.getAttribute("position");
  const x = Math.abs(points.getX(0)), z = Math.abs(points.getZ(0));
  expect(points.count).toBe(18);
  for (let i = 6; i < points.count; i++) {
    expect(Math.abs(points.getX(i))).toBeLessThan(x);
    expect(Math.abs(points.getZ(i))).toBeLessThan(z);
    expect(points.getY(i)).toBeGreaterThan(points.getY(0));
  }
  bay.dispose();
});

test("the clubhouse above the pool keeps the lighter plaster and continuous window courses", () => {
  const ring10 = site.roofPolys.find(p => p.idx === 128)!.ring10;
  const walls = (idx: number) => buildAerialHouses([{ idx, ring10, eave10: 78, ridge10: 126 }])!.walls;
  const club = walls(128), wing = walls(121);
  const at = club.getAttribute("wallAt"), paint = club.getAttribute("color");
  for (let i = 0; i < at.count; i += 6) {
    expect(at.getY(i + 2)).toBeCloseTo(10.2);
    expect(at.getZ(i)).toBe(at.getZ(i + 2));
    expect(paint.getZ(i)).toBeGreaterThan(wing.getAttribute("color").getZ(i));
    expect(paint.getZ(i) / paint.getX(i)).toBeGreaterThan(.85);
  }
  club.dispose(); wing.dispose();
});

test("tree shadow discs stay soft at midday and fade out completely at dusk and night", () => {
  const noonEye = treeShadeOpacity(39.83, 1, 0, 0);
  const noonAir = treeShadeOpacity(39.83, 1, 0, 1);
  expect(noonEye).toBeGreaterThan(0.2);
  expect(noonEye).toBeLessThanOrEqual(0.26);
  expect(noonAir).toBeLessThan(noonEye);
  expect(treeShadeOpacity(12, 0.7, 0.05, 0)).toBe(0);
  expect(treeShadeOpacity(14, 1, 0, 0)).toBe(0);
  expect(treeShadeOpacity(-10, 0, 1, 0)).toBe(0);
});

test("near broadleaf crowns replace flat solid core lumps with leaf cards within the pre-change triangle budget", () => {
  const near = buildBroadleafProto("near");
  const pos = near.getAttribute("position"), leaf = near.getAttribute("leafAt");
  let solidCoreVerts = 0, leafVerts = 0;
  for (let i = 0; i < pos.count; i++) {
    const z = leaf.getZ(i);
    if (z === 0) solidCoreVerts++;
    else if (z > 0) leafVerts++;
  }
  expect(solidCoreVerts).toBe(0);
  expect(leafVerts / 3).toBeGreaterThanOrEqual(500);
  expect(pos.count / 3).toBeLessThanOrEqual(810);
  near.dispose();
});

test("all surveyed trees inside the fenced tennis court enclosure are excluded while outside trees stay", () => {
  const inside = trees.filter(([x, z]) => Math.abs(x + 217.1) <= 21.3 / METRES && Math.abs(z - 66.45) <= 39.1 / METRES);
  expect(inside.length).toBeGreaterThanOrEqual(7);
  expect(inside.every(([x, z]) => inTennisCourt(x, z))).toBe(true);
  expect(inTennisCourt(-207.6, 49.2)).toBe(false);
  expect(inTennisCourt(-208.9, 47.7)).toBe(false);
});
