// No two buildings the Amsterdam view draws stand in each other: the places' buildings (or their parts) and every
// building the backdrop draws, over the whole map, share no more ground than a sliver where they also share height.
// Parts of one mapped building are left out (they are meant to overlap: a tower in a nave).
import assert from "node:assert/strict";
import { test } from "vitest";
import { amsterdamSociety } from "../../../../simulation/catalog/index.ts";
import { footprintOverlap } from "../../../shared/layout/footprint-overlap.ts";
import { skippedBuilding } from "../three/amsterdam-backdrop.ts";
import { amsterdamMap, type MapBuilding } from "./amsterdam-map-data.ts";
import { amsterdamMapLayout } from "./amsterdam-map-layout.ts";
import { SLIVER } from "./amsterdam-map-settle.ts";

const map = amsterdamMap();
const { sites, skip } = amsterdamMapLayout(amsterdamSociety());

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
