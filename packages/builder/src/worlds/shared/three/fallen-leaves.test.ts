import assert from "node:assert/strict";
import { test } from "vitest";
import { fallenMap, fallenShare, FallenLeaves } from "./fallen-leaves.ts";
import type { TreeFrame } from "./tree-field.ts";

const STRIDE = 28;
// One tree of 6 units on (0, 0), its crown 4 units wide.
const frame = (day: number, leaf: readonly [number, number, number], stage: number): TreeFrame => {
  const instances = new Float32Array(STRIDE);
  instances[3] = 6; instances[6] = .67; instances.set(leaf, 7); instances[26] = stage;
  return { source: { stride: STRIDE, count: 1, cells: [{ box: [-3, 3, -3, 3], floor: 0, ceiling: 6, trees: [0] }] }, instances, day, groups: [], fading: false } as unknown as TreeFrame;
};
const much = (map: Uint8Array, x: number, z: number): number => map[(Math.round((z + 64) / .5) * 256 + Math.round((x + 64) / .5)) * 4 + 3]!;

test("leaves lie on the ground from October on, and none in summer", () => {
  for (const day of [60, 105, 170, 270]) assert.equal(fallenShare(day), 0);
  assert.ok(fallenShare(290) > .3 && fallenShare(322) === 1 && fallenShare(360) < .4);
});

test("they lie under the crowns that turned or are bare, thinner toward the edge", () => {
  const autumn = fallenMap(frame(310, [.7, .6, .2], 2), -64, -64), bare = fallenMap(frame(322, [.3, .4, .2], 0), -64, -64);
  for (const map of [autumn, bare]) assert.ok(much(map, 0, 0) > much(map, 1.5, 0) && much(map, 1.5, 0) > 40 && much(map, 4, 0) === 0);
  assert.equal(much(fallenMap(frame(322, [.2, .3, .17], 2), -64, -64), 0, 0), 0, "an evergreen drops none");
});

test("the map follows the eye in steps and is made once a step", () => {
  const leaves = new FallenLeaves(), autumn = frame(310, [.7, .6, .2], 2), { fallenAt, fallenMap: map } = leaves.uniforms;
  leaves.update(autumn, [1, 2, 1]);
  const texture = map.value!, version = texture.version;
  leaves.update(autumn, [3, 2, 1]);
  assert.equal(texture.version, version);
  leaves.update(autumn, [20, 2, 1]);
  assert.ok(map.value === texture && texture.version > version && fallenAt.value[3] === 1);
  leaves.update(null, [20, 2, 1]);
  assert.equal(fallenAt.value[3], 0);
});

test("in summer the map says where a crown shades the grass", () => {
  const summer = fallenMap(frame(170, [.2, .3, .17], 2), -64, -64), leaves = new FallenLeaves();
  assert.ok(much(summer, 0, 0) > 200 && much(summer, 4, 0) === 0);
  leaves.update(frame(170, [.2, .3, .17], 2), [1, 2, 1]);
  assert.equal(leaves.uniforms.fallenAt.value[3], 2);
});
