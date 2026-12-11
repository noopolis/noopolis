import assert from "node:assert/strict";
import { test } from "vitest";
import { cityMapFiles } from "#city-maps";
import { decodeCityMap } from "../layout/city-map-data.ts";
import { treeCodes } from "../layout/city-map-format.ts";
import { plantTrees } from "../layout/city-tree-plan.ts";
import { TREE_KINDS } from "../layout/city-tree-species.ts";
import { TREE_FAR, TREE_NEAR } from "../../../shared/three/index.ts";
import { cityTreeField } from "./city-tree-field.ts";

const amsterdam = () => decodeCityMap("amsterdam", cityMapFiles("amsterdam")!, "kept");

test("Amsterdam draws every baked tree as its baked species, in the register's shares", { timeout: 30000 }, () => {
  const map = amsterdam(), file = cityMapFiles("amsterdam")!.map, field = cityTreeField(map)!;
  assert.equal(field.count, map.trees.length);
  assert.equal(map.treeKinds!.length, map.trees.length);
  assert.equal(file.treeSpecies!.kind.length, map.trees.length);
  const planted = plantTrees(map), share = (kind: string): number => planted.filter((t) => t.kind === kind).length / planted.length;
  map.treeKinds!.forEach((kind, i) => { if (kind !== "unknown") assert.equal(planted[i]!.kind, kind); });
  for (const kind of TREE_KINDS) {
    if (kind === "unknown") continue;
    const baked = treeCodes(file.treeSpecies!.kind).filter((k) => file.treeSpecies!.names[k] === kind).length;
    assert.ok(planted.filter((t) => t.kind === kind).length >= baked, kind);
  }
  // The register's own mix inside the drawn centre (Bomen, Gemeente Amsterdam): elms first, then planes.
  assert.ok(share("elm") > .45 && share("plane") > .1 && share("linden") > .05, "elm, plane and linden lead");
  assert.equal(field.instances(105).length, field.count * field.stride);
});

test("two loads of the city plant the same trees with the same floats", { timeout: 30000 }, () => {
  const a = cityTreeField(amsterdam())!, b = cityTreeField(amsterdam())!;
  assert.deepEqual(a.instances(200), b.instances(200));
  for (const tree of [0, 100, 5000]) assert.equal(a.model(tree, TREE_NEAR, 200), b.model(tree, TREE_NEAR, 200));
});

test("each main kind has its own crown, and far trees are much lighter than near ones", { timeout: 30000 }, () => {
  const map = amsterdam(), field = cityTreeField(map)!, planted = plantTrees(map);
  for (const kind of ["elm", "plane", "linden", "conifer", "willow", "poplar"]) {
    const tree = planted.findIndex((t) => t.kind === kind);
    const near = field.model(tree, TREE_NEAR, 200), far = field.model(tree, TREE_FAR, 200);
    assert.ok(far.length * 3 < near.length, kind);
  }
  const shapes = new Set(["elm", "plane", "linden", "conifer", "willow", "poplar"].map((kind) =>
    field.model(planted.findIndex((t) => t.kind === kind && t.variant === 0), TREE_NEAR, 200)));
  assert.equal(shapes.size, 6);
});
