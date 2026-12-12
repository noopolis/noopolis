import assert from "node:assert/strict";
import { test } from "vitest";
import { inFootprint } from "../../../shared/layout/index.ts";
import { wallStretches } from "./amsterdam-landmark-mass.ts";
import { edgesOf } from "./amsterdam-landmark-kit.ts";
import type { MapBuilding } from "./city-map-data.ts";
import type { Point2 } from "./street-path-types.ts";

const part = (ring: Point2[], top: number): MapBuilding => ({ rings: [ring], top, base: 0 }) as unknown as MapBuilding;
// A nave's north wall, x 0 to 10 along z 0, its inside to the south.
const nave = edgesOf([[0, 0], [0, 4], [10, 4], [10, 0]]).find((e) => e.n[1] < -.5)!;
const spans = (others: MapBuilding[]): [number, number, number][] => wallStretches(nave, others, (p) => Math.max(0, ...others.filter((o) => inFootprint(p, o.rings)).map((o) => o.top)))
  .flatMap(({ walls, from }) => walls.map((e) => [Math.min(e.a[0], e.b[0]), Math.max(e.a[0], e.b[0]), from].map((n) => Math.round(n * 100) / 100) as [number, number, number]))
  .sort((p, q) => p[0] - q[0]);

// A chapel against part of the wall: the wall stands to the ground either side of it, not over the chapel's eave
// along its whole length.
test("a wall runs to the ground beside a chapel against part of it", () => {
  assert.deepEqual(spans([part([[3, 0], [6, 0], [6, -2], [3, -2]], 1.5)]), [[0, 3, 0], [3, 6, 1.5], [6, 10, 0]]);
});

// A part a crack away stands against no wall, but the stretch along the crack, inside the floor, is kept apart from
// the stretch past it, outside.
test("a wall along a crack stays apart from the wall past it", () => {
  assert.deepEqual(spans([part([[2, -.2], [5, -.2], [5, -2], [2, -2]], 1.5)]), [[0, 2, 0], [2, 5, 0], [5, 10, 0]]);
});
