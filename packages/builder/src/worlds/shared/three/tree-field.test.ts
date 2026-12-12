import assert from "node:assert/strict";
import { test } from "vitest";
import type { AxisView } from "../layout/index.ts";
import { loadTreeAsset, treeAssetsPending, treeAssetVersion } from "./tree-assets.ts";
import { pickTrees, TREE_BANDS, TREE_FAR, TREE_MID, TREE_NEAR, type TreeSource } from "./tree-field.ts";

// Three trees in one cell at the origin, one in a cell far east; each band's model is its own array.
const models: Float32Array[] = [new Float32Array(6), new Float32Array(6), new Float32Array(6)];
const source: TreeSource = {
  cells: [{ box: [-5, 5, -5, 5], floor: 0, ceiling: 4, trees: [0, 1, 2] }, { box: [995, 1005, -5, 5], floor: 0, ceiling: 4, trees: [3] }],
  count: 4, stride: 1,
  model: (_tree, lod) => models[lod]!,
  instances: (day) => new Float32Array(4).fill(day),
};
// Looking straight down on the origin, the canvas 200 pixels across.
const view = (scale: number): AxisView => ({ right: [1, 0, 0], down: [0, 0, 1], front: [0, -1, 0], scale, ox: 100, oy: 100, w: 200, h: 200 });

test("trees draw by how many pixels a unit spans, and nothing off the canvas or beyond the far band", () => {
  const near = pickTrees(source, view(TREE_BANDS[0]), new Set(), 100, null)!;
  assert.deepEqual(near.groups.map((g) => [models.indexOf(g.model), [...g.trees]]), [[TREE_NEAR, [0, 1, 2]]]);
  assert.equal(models.indexOf(pickTrees(source, view(TREE_BANDS[1]), new Set(), 100, null)!.groups[0]!.model), TREE_MID);
  assert.equal(models.indexOf(pickTrees(source, view(TREE_BANDS[2]), new Set(), 100, null)!.groups[0]!.model), TREE_FAR);
  assert.equal(pickTrees(source, view(TREE_BANDS[2] * .9), new Set(), 100, null)!.groups.length, 0);
});

test("a frame that picks what the last did is the last frame, so nothing is uploaded again", () => {
  const first = pickTrees(source, view(10), new Set(), 100, null)!;
  assert.equal(pickTrees(source, view(10), new Set(), 100, first), first);
  assert.equal(pickTrees(source, view(11), new Set(), 100, first), first, "a zoom within the band picks the same trees");
  const hidden = pickTrees(source, view(10), new Set([1]), 100, first)!;
  assert.notEqual(hidden, first);
  assert.deepEqual([...hidden.groups[0]!.trees], [0, 2]);
  const later = pickTrees(source, view(10), new Set([1]), 101, hidden)!;
  assert.notEqual(later, hidden);
  assert.equal(later.instances[0], 101);
});

test("a loaded species replaces its stand-in even with a stationary camera", async () => {
  const revision = treeAssetVersion();
  const field = { ...source, model: () => models[treeAssetVersion() - revision]! };
  const first = pickTrees(field, view(10), new Set(), 100, null)!;
  const loaded = loadTreeAsset("elm");
  assert.ok(treeAssetsPending());
  await loaded;
  assert.ok(!treeAssetsPending());
  const second = pickTrees(field, view(10), new Set(), 100, first)!;
  assert.equal(first.groups[0]!.model, models[0]);
  assert.equal(second.groups[0]!.model, models[1]);
  assert.equal(pickTrees(field, view(10), new Set(), 100, second), second);
});

test("the visibility cache preserves past picks and responds to a changing far plane", () => {
  const field = { ...source, cells: [{ box: [-5,5,-45,-35] as const, floor: 0, ceiling: 4, trees: [0] }] };
  const at = (far: number): AxisView => ({
    ...view(10), down: [0,-1,0], front: [0,0,1], perspective: { eye: [0,0,0], near: .1, focal: 200, far },
  });
  const first = pickTrees(field, at(60), new Set(), 100, null)!;
  const second = pickTrees(field, at(30), new Set(), 100, first)!;
  assert.equal(first.groups.length, 1);
  assert.equal(second.groups.length, 0);
  assert.equal(pickTrees(field, at(55), new Set(), 100, first), first);
  assert.equal(pickTrees(field, at(10), new Set(), 100, second), second);
});
