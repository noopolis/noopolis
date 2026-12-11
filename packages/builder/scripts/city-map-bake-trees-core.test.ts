import assert from "node:assert/strict";
import { test } from "vitest";
import { TREE_KINDS } from "../src/worlds/engines/street/layout/city-tree-species.ts";
import { bakeTrees, SAME_TREE, type RegisterTree } from "./city-map-bake-trees-core.ts";

type P = readonly [number, number];
// The register's places are already map units here: latitude is z, longitude x.
const project = (lat: number, lon: number): P => [lon, lat];
const inside = ([x]: P): boolean => x < 100;
const tree = (id: number, lon: number, lat: number, species: string, height = "c. 9 tot 12 m."): RegisterTree =>
  ({ id, lon, lat, species, height, year: 1990 });
const register = [
  tree(1, 0.04, 0, "Ulmus hollandica 'Vegeta'"), tree(2, 10, 5, "Platanus x hispanica", "f. 18 tot 24 m."),
  tree(3, 20, -5, "Onbekend", "Onbekend"), tree(4, 500, 0, "Tilia europaea"),
];
const mapped: P[] = [[0.5, 0], [30, 30], [10, 5 + SAME_TREE + .1], [600, 0]];

test("a bake keeps every register tree inside the outline, and only the mapped trees the register does not know", () => {
  const baked = bakeTrees(register, mapped, project, inside);
  assert.deepEqual(baked.trees, [[20, -5], [0, 0], [10, 5], [10, 7.1], [30, 30]]);
  assert.deepEqual(baked.kind.map((k) => TREE_KINDS[k]), ["unknown", "elm", "plane", "unknown", "unknown"]);
  assert.deepEqual(baked.height, [0, 11, 21, 0, 0]);
  assert.equal(baked.register, 3);
  assert.equal(baked.mapped, 2);
  assert.equal(baked.counts.elm, 1);
  assert.equal(baked.counts.unknown, 3);
});

test("baking a map again changes nothing", () => {
  const first = bakeTrees(register, mapped, project, inside);
  assert.deepEqual(bakeTrees(register, first.trees, project, inside), first);
});
