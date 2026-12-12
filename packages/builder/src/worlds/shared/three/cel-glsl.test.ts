import assert from "node:assert/strict";
import { test } from "vitest";
import { celInkWeight, celLens } from "./cel-glsl.ts";

const view = { right: [1, 0, 0], down: [0, -0.7, 0.7], front: [0, 0.7, 0.7], scale: 20, ox: 0, oy: 0, w: 400, h: 300 } as const;

test("a parallel camera reads world units per texel from its scale and depth across twice its reach", () => {
  assert.deepEqual(celLens(view, 64, 0.5), { lens: [0, 0, 0], range: 128, texel: 0.025 });
  // Three CSS pixels per texel (the pixel look) at the same scale.
  assert.equal(celLens(view, 64, 3).texel, 0.15);
});

test("a perspective camera passes near and far and its texel per unit of distance from the focal length", () => {
  const eye = { ...view, perspective: { eye: [0, 2, 0], focal: 500, near: 0.5, far: 4000 } };
  assert.deepEqual(celLens(eye, 64, 0.5), { lens: [1, 0.5, 4000], range: 0, texel: 0.001 });
});

test("ink fades from full at street and tour zoom to a third over the whole city", () => {
  assert.equal(celInkWeight(20), 1);
  assert.equal(celInkWeight(11), 1);
  assert.equal(celInkWeight(1), 0.32);
  assert.ok(celInkWeight(6) > 0.32 && celInkWeight(6) < 1);
});
