import assert from "node:assert/strict";
import { test } from "vitest";
import { ringArea } from "../../../shared/layout/index.ts";
import { partsOutline } from "./city-map-parts-outline.ts";
import type { Point2 } from "./street-path-types.ts";

const box = (l: number, r: number, n: number, f: number): Point2[][] => [[[l, n], [r, n], [r, f], [l, f]]];
const areas = (rings: Point2[][] | undefined): number[] => (rings ?? []).map((ring) => Math.round(ringArea(ring) * 1000) / 1000);

test("parts sharing a wall or overlapping make one outline", () => {
  assert.deepEqual(areas(partsOutline([box(0, 4, 0, 2), box(4, 6, 0, 2)])), [12]);
  assert.deepEqual(areas(partsOutline([box(0, 4, 0, 2), box(3, 6, 1, 3)])), [13]);
});

// Mapped parts meet a few centimetres apart; the floor runs across the crack to the walls on either side of it.
test("the outline closes a crack between parts narrower than a crack, straight or tapering", () => {
  for (const crack of [.06, .25]) assert.deepEqual(areas(partsOutline([box(0, 4, 0, 2), box(4 + crack, 6, 0, 2)])), [12]);
  const leaning: Point2[][] = [[[4, 0], [6, 0], [6, 2], [4.2, 2]]];
  assert.deepEqual(areas(partsOutline([box(0, 4, 0, 2), leaning])), [12]);
});

test("parts standing apart make no one outline", () => {
  assert.equal(partsOutline([box(0, 4, 0, 2), box(5, 6, 0, 2)]), undefined);
});

test("a courtyard closed round by parts stays open", () => {
  const ring = [box(0, 6, 0, 1), box(0, 6, 3, 4), box(0, 1, 1, 3), box(5, 6, 1, 3)];
  assert.deepEqual(areas(partsOutline(ring)), [24, 8]);
});
