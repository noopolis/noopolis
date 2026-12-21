import assert from "node:assert/strict";
import { test } from "vitest";
import { citySolids } from "./city-solids.ts";
import { footprintFloor } from "./footprint-floor.ts";
import { inFootprint } from "./footprint-geometry.ts";
import { planFootprint } from "./footprint-plan.ts";
import type { PlanRoom } from "./interior-types.ts";
import type { FloorFixtures } from "./place-frame.ts";

const room = (name: string): PlanRoom => ({ type: "office", name, people: [] });

// A long block with a chamber open from its first floor through the third: one bench stands on the chamber's floor.
function chamber() {
  const { frame, floors } = planFootprint<PlanRoom>({
    rings: [[[0, 0], [30, 0], [30, 16], [0, 16]]], door: [0, 8], base: .34, eave: 8, kind: "office", scale: .7, storeys: 4,
    floors: [[room("Hall")], [room("Office")], [room("Office")], [room("Office")]], spare: (floor, slot) => room("Spare " + floor + "/" + slot),
    axis: [1, 0], hall: { width: 8, through: [15, 8] },
    wells: [{ centre: [15, 8], half: [4, 3], from: 1, to: 3, floor: "#123456" }],
    fixtures: (): FloorFixtures[] => {
      const m = citySolids();
      m.box(0, .2, 0, 1, .5, 1, "#abcdef");
      return [{ faces: [], labels: [] }, { faces: m.faces, labels: [] }, { faces: [], labels: [] }, { faces: [], labels: [] }];
    },
  });
  const place = { id: "chamber", kind: "office", use: "office", unitSites: [], plan: { floors }, frame, x: 15, z: 8,
    shell: { width: 30, depth: 16, base: 0, height: 8, first: 0, end: 0 } };
  return { frame, floor: (index: number) => footprintFloor(place, index) };
}

const level = (points: readonly (readonly number[])[]): boolean => points.every((p) => Math.abs((p[1] ?? 0) - (points[0]?.[1] ?? 0)) < 1e-6);

test("a well's rectangle is in plan coordinates about the frame's origin", () => {
  const { frame } = chamber();
  const [l, r, n, f] = frame.wells?.[0]?.rect ?? [];
  assert.ok(Math.abs((r ?? 0) - (l ?? 0) - 8) < 1e-6 && Math.abs((f ?? 0) - (n ?? 0) - 6) < 1e-6, "its size is twice its halves");
});

test("the floors above a well's own leave it open and look down onto what stands in it", () => {
  const { frame, floor } = chamber();
  const own = floor(1), above = floor(3), base = frame.levels[3] ?? 0, drop = (frame.levels[1] ?? 0) - base;
  const covers = (points: readonly (readonly number[])[]): boolean => inFootprint([15, 8], [points.map((p): [number, number] => [p[0] ?? 0, p[2] ?? 0])]);
  const slabAt = (faces: typeof own.faces, y: number): boolean => faces.some((face) => level(face.points) && covers(face.points)
    && Math.abs((face.points[0]?.[1] ?? 0) - y) < .2);
  assert.ok(slabAt(own.faces, frame.levels[1] ?? 0), "the well's own floor keeps its slab");
  assert.ok(!slabAt(above.faces, base), "no slab or paving crosses the well above its own floor");
  assert.ok(above.faces.some((face) => face.paint.css === "rgb(18,52,86)" && Math.abs((face.points[0]?.[1] ?? 0) - (base + drop + .125 * .7)) < .05),
    "the well's floor shows at its own height");
  assert.ok(above.faces.some((face) => face.paint.css === "rgb(171,205,239)" && (face.points[0]?.[1] ?? 0) < base), "the bench shows below");
  assert.ok(above.aisle && own.aisle, "both floors walk round the well");
  assert.equal(floor(0).aisle, undefined, "the floor under the well walks its hall");
});
