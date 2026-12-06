// No two buildings the Amsterdam view draws stand in each other: the places' buildings (or their parts) and every
// building the backdrop draws, over the whole map, share no more ground than a sliver where they also share height.
// Parts of one mapped building are left out (they are meant to overlap: a tower in a nave).
import assert from "node:assert/strict";
import { test } from "vitest";
import { amsterdamSociety } from "../../../../simulation/catalog/index.ts";
import { footprintOverlap } from "../../../shared/layout/footprint-overlap.ts";
import { skippedBuilding } from "../three/city-backdrop.ts";
import { cityMap, type MapBuilding } from "./city-map-data.ts";
import { cityMapLayout } from "./city-map-layout.ts";
import { SLIVER, settleBuildings } from "./city-map-settle.ts";

const map = cityMap("amsterdam");
const { sites, skip } = cityMapLayout(amsterdamSociety());

test("no two drawn Amsterdam buildings share more than a sliver of ground at the same height", { timeout: 60000 }, () => {
  const places = [...sites.values()].flatMap(({ building }) => !building ? [] :
    building.parts?.length ? building.parts.map((index) => map.buildings[index]!) : [building]);
  const backdrop = map.buildings.filter((b) => !skippedBuilding(b, skip) && (b.rings[0]?.length ?? 0) >= 3);
  const drawn = new Set([...places, ...backdrop]);
  const name = (b: MapBuilding): string => b.index + " (" + (b.name ?? b.use) + " " + b.base.toFixed(1) + "-" + b.top.toFixed(1) + ")";
  const overlaps: string[] = [];
  for (const a of drawn) {
    const [l, r, n, f] = a.box;
    for (const b of map.buildingsNear((l + r) / 2, (n + f) / 2, Math.max(r - l, f - n) / 2)) {
      if (b.index <= a.index || !drawn.has(b) || (a.partOf !== undefined && a.partOf === b.partOf)) continue;
      if (Math.min(a.top, b.top) <= Math.max(a.base, b.base)) continue;
      const ground = footprintOverlap(a.rings, b.rings);
      if (ground > SLIVER) overlaps.push(name(a) + " and " + name(b) + " share " + ground.toFixed(1) + " at " + a.centre.map(Math.round).join(","));
    }
  }
  assert.ok(drawn.size > 15000, drawn.size + " drawn buildings");
  assert.deepEqual(overlaps, []);
});

test("the Nieuwmarkt's metro station hall, under the houses round the square, is drawn nowhere", () => {
  const halls = map.buildings.filter((b) => b.name === "Nieuwmarkt" && b.use === "station");
  assert.ok(halls.length >= 1 && halls.every((hall) => hall.hidden && skippedBuilding(hall, new Set())));
  const waag = map.buildings.find((b) => b.name === "Waag" && b.parts?.length)!;
  assert.ok(!map.buildingsNear(waag.centre[0], waag.centre[1], 120).some((b) => b.hidden), "a hidden building is found by place");
});

test("hides same-building parts wholly buried inside a sibling while keeping taller towers", () => {
  const box = (pts: [number, number][]): [number, number, number, number] => [
    Math.min(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[0])),
    Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[1])),
  ];
  const rect = (x0: number, x1: number, z0: number, z1: number): [number, number][] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  const whole: MapBuilding = {
    index: 0, rings: [rect(0, 20, 0, 20)], use: "church", roof: "unknown", top: 9, base: 0, year: 0,
    centre: [10, 10], box: [0, 20, 0, 20], outline: true, parts: [1, 2, 3],
  };
  const nave: MapBuilding = {
    index: 1, rings: [rect(0, 20, 0, 20)], use: "church", roof: "unknown", top: 9, base: 0, year: 0,
    centre: [10, 10], box: box(rect(0, 20, 0, 20)), partOf: 0,
  };
  const buried: MapBuilding = {
    index: 2, rings: [rect(4, 16, 4, 16)], use: "church", roof: "unknown", top: 9, base: 0, year: 0,
    centre: [10, 10], box: box(rect(4, 16, 4, 16)), partOf: 0,
  };
  const tower: MapBuilding = {
    index: 3, rings: [rect(8, 12, 8, 12)], use: "church", roof: "pyramidal", top: 20, base: 0, year: 0,
    centre: [10, 10], box: box(rect(8, 12, 8, 12)), partOf: 0,
  };
  const all = [whole, nave, buried, tower];
  for (const _ of settleBuildings(all, () => all)) void _;
  assert.equal(buried.hidden, true);
  assert.equal(nave.hidden, undefined);
  assert.equal(tower.hidden, undefined);
  assert.deepEqual(whole.parts, [1, 3]);
});
