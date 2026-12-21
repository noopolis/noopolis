import assert from "node:assert/strict";
import { test } from "vitest";
import type { PlaceFrame, Point, Point2 } from "../layout/index.ts";
import { placedPieces, placing, type Placing } from "./city-cutaway-placing.ts";

// A frame at the world's origin, so its plan is the world's x and z.
const frame = (ring: Point2[]): PlaceFrame => ({ x: 0, z: 0, yaw: 0, rings: [ring], levels: [0, 3] }) as unknown as PlaceFrame;
// A wall 3 high from one plan point to another.
const wall = ([ax, az]: Point2, [bx, bz]: Point2): Point[] => [[ax, 0, az], [bx, 0, bz], [bx, 3, bz], [ax, 3, az]];
// The kind and the outward normal (rounded) of a placing.
const kind = (at: Placing): string => at.kind === "flat" ? "flat" : `${at.kind} ${at.normal.map((n) => Math.round(n) || 0).join(",")}`;
const square = frame([[-5, -5], [5, -5], [5, 5], [-5, 5]]);

test("a wall set a little inside or outside the outline, along it, is the outer wall facing out", () => {
  assert.equal(kind(placing(square, wall([-4, 4.7], [4, 4.7]))), "outer 0,1");
  assert.equal(kind(placing(square, wall([-4, 5.3], [4, 5.3]))), "outer 0,1");
  assert.equal(kind(placing(square, wall([-4, 4], [4, 4]))).split(" ")[0], "inner");
  assert.equal(kind(placing(square, wall([-4, 6], [4, 6]))).split(" ")[0], "protruding");
});

test("a wall facing another wing across a narrow slot stands between parts; across a wide one it is outer", () => {
  const slot = (w: number): PlaceFrame => frame([[-5, -5], [5, -5], [5, 5], [w, 5], [w, 0], [-w, 0], [-w, 5], [-5, 5]]);
  assert.equal(kind(placing(slot(.15), wall([.15, 1], [.15, 4]))).split(" ")[0], "inner");
  assert.equal(kind(placing(slot(1), wall([1, 1], [1, 4]))), "outer -1,0");
});

test("a wall in a strip of footprint thinner than a slot faces away from the plan centre", () => {
  const strip = frame([[-5, -5], [5, -5], [5, -4.8], [-5, -4.8]]);
  assert.equal(kind(placing(strip, wall([-4, -4.8], [4, -4.8]))), "outer 0,-1");
});

test("a wall running past a turret is outer beside it and inner where the turret stands in front of it", () => {
  const turret = frame([[-5, -5], [5, -5], [5, 5], [3, 5], [3, 6], [1, 6], [1, 5], [-5, 5]]);
  const pieces = placedPieces(turret, wall([-4, 5], [4, 5])).map(({ points, at }) => [Math.min(...points.map((p) => p[0]!)), kind(at).split(" ")[0]]);
  assert.deepEqual(pieces.sort((p, q) => Number(p[0]) - Number(q[0])), [[-4, "outer"], [1, "inner"], [3, "outer"]]);
  assert.equal(placedPieces(square, wall([-4, 4.7], [4, 4.7])).length, 1);
  // What of the wall stands below a ceiling is cut the same way.
  const face = wall([-4, 5], [4, 5]), low = face.map(([x, y, z]) => [x!, Math.min(y!, 1.5), z!]);
  const lower = placedPieces(turret, face, low).map(({ points, at }) => [Math.min(...points.map((p) => p[0]!)), Math.max(...points.map((p) => p[1]!)), at.kind]);
  assert.deepEqual(lower.sort((p, q) => Number(p[0]) - Number(q[0])), [[-4, 1.5, "outer"], [1, 1.5, "inner"], [3, 1.5, "outer"]]);
});
