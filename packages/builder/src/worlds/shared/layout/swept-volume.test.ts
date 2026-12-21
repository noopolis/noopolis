import assert from "node:assert/strict";
import { test } from "vitest";
import { insetRing, prismCoversPrism, sweepMeets } from "./swept-volume.ts";

const box = (x0: number, x1: number, z0: number, z1: number): [number, number][] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];

test("insetRing draws a ring in along every edge whichever way it winds, and never turns a thin one over", () => {
  assert.deepEqual(insetRing(box(0, 10, 0, 6), 0.5), [[0.5, 0.5], [9.5, 0.5], [9.5, 5.5], [0.5, 5.5]]);
  assert.deepEqual(insetRing(box(0, 10, 0, 6).reverse(), 0.5), [[0.5, 5.5], [9.5, 5.5], [9.5, 0.5], [0.5, 0.5]]);
  const thin = insetRing(box(0, 10, 0, 0.2), 1);
  assert.ok(thin.every(([, z]) => z > 0 && z < 0.2), "a sliver stays the right way out");
});

test("sweepMeets finds an occluder the slid target crosses, even when every corner of each lies on the other's edges", () => {
  const target = box(0, 1, 0, 1);
  assert.equal(sweepMeets(target, box(1.5, 2, 0.2, 0.8), 1, 0, 0, 3), true, "slid into it");
  assert.equal(sweepMeets(target, box(1.5, 2, 0.2, 0.8), -1, 0, 0, 3), false, "slid away from it");
  assert.equal(sweepMeets(target, box(1.5, 2, 0.2, 0.8), 1, 0, 0, 0.4), false, "stops short of it");
  assert.equal(sweepMeets(target, box(-1, 3, 0.4, 0.6), 0, 1, 0, 0.1), true, "a long thin bar across the target");
  assert.equal(sweepMeets(target, box(1.2, 3.8, 0.1, 0.9), 1, 0, 0, 5), true, "its corners all in the band");
});

test("prismCoversPrism counts a wall only where it rises across the line of sight", () => {
  const front = [0, Math.sin(0.5), Math.cos(0.5)] as const, floor = insetRing(box(-4, 4, -4, 4), 0.1);
  const at = (ring: [number, number][], top: number) => prismCoversPrism(floor, 3, 4.3, insetRing(ring, 0.25), 0, top, front);
  assert.equal(at(box(-4, 4, 4, 12), 9), true, "the house in front");
  assert.equal(at(box(-4, 4, 10, 18), 9), true, "a tall house across the street");
  assert.equal(at(box(-4, 4, 10, 18), 5), false, "a house across the street lower than the sight line");
  assert.equal(at(box(-4, 4, -12, -4), 30), false, "a tower behind");
  assert.equal(at(box(4, 12, -4, 4), 30), false, "a tower beside");
});
