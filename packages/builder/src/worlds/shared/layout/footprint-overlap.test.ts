import assert from "node:assert/strict";
import { test } from "vitest";
import { footprintOverlap, keepLeft, ringOverlap } from "./footprint-overlap.ts";
import type { Point2 } from "./footprint-geometry.ts";

const square = (x: number, z: number, size: number): Point2[] => [[x, z], [x + size, z], [x + size, z + size], [x, z + size]];
const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-9;

test("two footprints share the ground both cover, whichever way their rings run", () => {
  assert.ok(near(ringOverlap(square(0, 0, 4), square(2, 1, 4)), 2 * 3));
  assert.ok(near(ringOverlap(square(0, 0, 4), [...square(2, 1, 4)].reverse()), 6));
  // Neighbours along a party wall, and buildings apart, share none.
  assert.equal(ringOverlap(square(0, 0, 4), square(4, 0, 4)), 0);
  assert.equal(ringOverlap(square(0, 0, 4), square(9, 9, 1)), 0);
  // An L against a square in its notch: none; over its corner: the corner.
  const ell: Point2[] = [[0, 0], [4, 0], [4, 2], [2, 2], [2, 4], [0, 4]];
  assert.ok(near(ringOverlap(ell, square(2, 2, 2)), 0));
  assert.ok(near(ringOverlap(ell, square(1, 1, 2)), 3));
});

test("a courtyard is no shared ground", () => {
  const yard = [square(0, 0, 6), [...square(2, 2, 2)].reverse()];
  assert.ok(near(footprintOverlap(yard, [square(1, 1, 4)]), 16 - 4));
  assert.ok(near(footprintOverlap(yard, [square(2, 2, 2)]), 0));
});

test("a polygon keeps what lies left of a line", () => {
  const kept = keepLeft(square(0, 0, 4), [0, 1], [4, 1]);
  assert.deepEqual(kept.map(([, z]) => z >= 1), kept.map(() => true));
  assert.equal(kept.length, 4);
});
