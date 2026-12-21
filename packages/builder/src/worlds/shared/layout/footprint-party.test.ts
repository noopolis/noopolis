import assert from "node:assert/strict";
import { test } from "vitest";
import { wallEdges, windowWalls, type Point2 } from "./footprint-geometry.ts";

test("a flat cut out of a larger building opens no window in the wall it shares with the next flat", () => {
  const ring: Point2[] = [[0, 0], [4, 0], [4, 3], [0, 3]];
  const party: [Point2, Point2][] = [[[4, -1], [4, 5]]];
  const glazed = windowWalls(wallEdges(ring), party);
  assert.equal(glazed.length, 3);
  assert.ok(glazed.every(([a, b]) => a[0] !== 4 || b[0] !== 4), "the party wall keeps its windows shut");
  assert.equal(windowWalls(wallEdges(ring), undefined).length, 4);
});
