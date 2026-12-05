import assert from "node:assert/strict";
import { test } from "vitest";
import { amsterdamMap } from "./amsterdam-map-data.ts";
import { storeysOf } from "../../../shared/layout/footprint-plan.ts";
import { partEave } from "./amsterdam-map-parts.ts";
import { mapBuildingId, mapVisits } from "./amsterdam-map-visit.ts";

const map = amsterdamMap(), visits = mapVisits(map, new Set());
// The Waag on the Nieuwmarkt: a hall of several parts, seven towers and a lantern standing on the roof.
const waag = map.buildings.find((b) => b.name === "Waag" && b.parts?.length)!;
const parts = waag.parts!.map((index) => map.buildings[index]!);
const lantern = parts.find((part) => part.base > 1)!;
const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6;

test("the Waag opens with storeys for its hall, not for the lantern on its roof", () => {
  const opened = visits.open(mapBuildingId(waag.index))!, floor = opened.building.shell.base;
  const hall = Math.max(...parts.filter((part) => part.base === 0).map(partEave));
  assert.equal(opened.building.plan.floors.length, storeysOf(floor, hall));
  assert.ok(storeysOf(floor, hall) < storeysOf(floor, lantern.top));
});

test("the lantern on the Waag's roof stands on walls of its own under its spire", () => {
  const { shell } = visits.open(mapBuildingId(waag.index))!;
  const walls = shell.faces.filter((face) => face.points.length === 4 && face.points.some(([, y = 0]) => near(y, lantern.base))
    && face.points.some(([, y = 0]) => y > lantern.base + 1));
  assert.ok(walls.length >= (lantern.rings[0]?.length ?? 0) - 1, walls.length + " lantern walls");
  // Each tower ends in a point: roof faces rising from its eave to an apex over its middle.
  for (const tower of parts.filter((part) => part.roof === "pyramidal")) {
    const ring = tower.rings[0]!, [cx, cz] = ring.reduce(([x, z], p) => [x + p[0] / ring.length, z + p[1] / ring.length], [0, 0]);
    const apexes = shell.faces.filter(({ points }) => points.length === 3 && points.some(([x = 0, y = 0, z = 0]) =>
      Math.hypot(x - cx, z - cz) < 1e-3 && points.every(([, other = 0]) => other <= y) && points.filter(([, other = 0]) => other < y).length === 2));
    assert.ok(apexes.length >= ring.length - 1, "tower " + tower.index + " has " + apexes.length + " roof faces up to its apex");
  }
});
