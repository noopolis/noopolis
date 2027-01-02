import assert from "node:assert/strict";
import { expect, test } from "vitest";
import { pinLook } from "../../../core/index.ts";
import { cityMapFiles } from "#city-maps";
import { decodeCityMap, type CityMap } from "../layout/city-map-data.ts";
import { treeCodes } from "../layout/city-map-format.ts";
import { plantTrees } from "../layout/city-tree-plan.ts";
import { TREE_KINDS } from "../layout/city-tree-species.ts";
import { TREE_FAR, TREE_NEAR, loadTreeAsset, treeAsset } from "../../../shared/three/index.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { joinedTrees } from "./city-paged-trees.ts";
import { cityTreeField, cityTreeFieldSteps } from "./city-tree-field.ts";

const amsterdam = () => decodeCityMap("amsterdam", cityMapFiles("amsterdam")!, "kept");

test("phone planting spreads both the trunks and first colours over batches without changing their order", () => {
  const count = 1024, map = { city: "berlin", trees: Array.from({ length: count }, (_, i) => [i % 32, Math.floor(i / 32)]) } as unknown as CityMap;
  const moves = new Map<number, Point2 | null>([[0, [47, 21]], [1, null]]);
  const skip = new Set([7]), read = () => moves;
  const direct = cityTreeField(map, skip, read)!;
  const steps = cityTreeFieldSteps(map, skip, read, 105);
  let next = steps.next(), batches = 0;
  while (!next.done) { batches++; next = steps.next(); }
  expect(batches).toBeGreaterThanOrEqual(2 * Math.floor(count / 128) - 1);
  const staged = next.value!;
  assert.deepEqual(staged.cells, direct.cells);
  for (const day of [105, 235]) {
    const data = staged.instances(day);
    assert.deepEqual(data, direct.instances(day));
    assert.equal(staged.instances(day), data);
    for (const i of [0, 7, count - 1]) assert.equal(staged.model(i, TREE_FAR, day), direct.model(i, TREE_FAR, day));
  }
});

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
  const counts = new Map<string, number>();
  for (const kind of map.treeKinds!) if (kind !== "unknown") counts.set(kind, (counts.get(kind) ?? 0) + 1);
  const mostCommon = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 5);
  assert.deepEqual(mostCommon.map(([kind]) => kind), ["elm", "plane", "linden", "maple", "blossom"]);
  // The register's own mix inside the drawn centre (Bomen, Gemeente Amsterdam): elms first, then planes.
  assert.ok(share("elm") > .45 && share("plane") > .1 && share("linden") > .05, "elm, plane and linden lead");
  assert.equal(field.instances(105).length, field.count * field.stride);
});

test("two loads of the city plant the same trees with the same floats", { timeout: 30000 }, () => {
  const a = cityTreeField(amsterdam())!, b = cityTreeField(amsterdam())!;
  assert.deepEqual(a.instances(200), b.instances(200));
  for (const tree of [0, 100, 5000]) assert.equal(a.model(tree, TREE_NEAR, 200), b.model(tree, TREE_NEAR, 200));
});

test("each main kind has its own crown, and far trees are much lighter than near ones", { timeout: 30000 }, async () => {
  const map = amsterdam(), field = cityTreeField(map)!, planted = plantTrees(map);
  for (const kind of ["elm", "plane", "linden", "conifer", "willow", "poplar"]) {
    await loadTreeAsset(kind);
    const tree = planted.findIndex((t) => t.kind === kind);
    const near = field.model(tree, TREE_NEAR, 200), far = field.model(tree, TREE_FAR, 200);
    assert.ok(far.length * 3 < near.length, kind);
  }
  const shapes = new Set(["elm", "plane", "linden", "conifer", "willow", "poplar"].map((kind) =>
    field.model(planted.findIndex((t) => t.kind === kind && t.variant === 0), TREE_NEAR, 200)));
  assert.equal(shapes.size, 6);
});

const berlin = () => decodeCityMap("berlin", cityMapFiles("berlin")!, "kept");

test("Berlin draws its register's mix: lindens first, then maples, oaks, beeches and chestnuts", { timeout: 30000 }, () => {
  const map = berlin(), planted = plantTrees(map), field = cityTreeField(map)!;
  assert.equal(field.count, map.trees.length);
  const share = (kind: string): number => map.treeKinds!.filter((k) => k === kind).length / map.trees.length;
  // Baumbestand Berlin inside the drawn Mitte: about a quarter lindens and a fifth maples, a tenth oaks.
  assert.ok(share("linden") > .22 && share("maple") > .18 && share("oak") > .08, "linden, maple and oak lead");
  assert.ok(share("linden") > share("maple") && share("maple") > share("oak") && share("oak") > share("beech"));
  assert.ok(share("beech") > .03 && share("chestnut") > .025 && share("plane") > .015 && share("robinia") > .008);
  assert.ok(planted.some((t) => t.kind === "oak") && planted.some((t) => t.kind === "robinia") && planted.some((t) => t.kind === "beech"));
});

test("a bare tree near the eye is wood only: thin branches and twigs, no lumps of twig haze", async () => {
  await loadTreeAsset("oak");
  const map = { trees: [[0, 0]], treeKinds: ["oak"], treeHeights: [16], hasTerrain: false } as unknown as Parameters<typeof cityTreeField>[0];
  const field = cityTreeField(map)!, model = field.model(0, TREE_NEAR, 20);
  // The actual trunk includes end caps. Check the skeleton directly instead of
  // assuming each of its triangles has the proportions of a whole branch.
  const mesh = treeAsset("oak", plantTrees(map)[0]!.variant)!;
  const wood = mesh.indices.filter(i => ["wood", "twig"].includes(mesh.parts[mesh.partOf[i]!]!));
  assert.ok(wood.length > 0 && wood.length < mesh.indices.length);
  assert.equal(model.length, wood.length * 6);
  for (let i = 0; i < model.length; i += 6) {
    assert.equal(model[i + 5], 0);
    assert.ok([1, 2, 4].includes(model[i + 3]!));
  }
});

test("trees on a newly streamed page batch with the working map, preserving its indices", () => {
  const page = (x: number) => cityTreeField({ city: "rome", trees: [[x, 0]], hasTerrain: false } as unknown as Parameters<typeof cityTreeField>[0])!;
  const local = page(10), streamed = page(400);
  const field = joinedTrees([local, streamed])!;
  assert.equal(field.count, 2);
  assert.deepEqual(field.cells.map(c => c.trees), [[0], [1]]);
  assert.equal(field.instances(150)[0], 10);
  assert.equal(field.instances(150)[field.stride], 400);
  assert.equal(field.model(1, TREE_FAR, 150), streamed.model(0, TREE_FAR, 150));
  assert.equal(joinedTrees([local]), local);
});

test("Almagro keeps the street census and a surveyed pair of jacarandas on Guardia Vieja", () => {
  const map = decodeCityMap("buenos-aires-almagro", cityMapFiles("buenos-aires-almagro")!, "kept");
  assert.match(map.attribution, /Arbolado público lineal/);
  assert.equal(map.treeKinds?.length, map.trees.length);
  for (const [x, z] of [[-32.7, -341.4], [-26, -340.6]]) {
    const index = map.trees.findIndex(([tx, tz]) => tx === x && tz === z);
    assert.equal(map.treeKinds?.[index], "jacaranda");
  }
});

test("trees given another place stand there once it is known, and one left out is out of sight", () => {
  const map = { city: "berlin", bounds: [0, 100, 0, 100], trees: [[10, 10], [20, 20], [30, 30]], hasTerrain: false } as unknown as CityMap;
  const places = new Map<number, Point2 | null>([[0, [12, 9]], [2, null]]);
  let known = false;
  const field = cityTreeField(map, undefined, () => known ? places : undefined)!, at = (tree: number) => [...field.instances(180).slice(tree * field.stride, tree * field.stride + 3)];
  const before = field.instances(180), ground = at(0)[1]!;
  expect([at(0), field.instances(180)]).toEqual([[10, ground, 10], before]);
  known = true;
  expect(field.places?.()).toBe(places);
  expect([at(0), at(1)]).toEqual([[12, ground, 9], [20, ground, 20]]);
  expect(at(2)[1]).toBeLessThan(-100);
  expect(field.instances(180)).not.toBe(before);
});

test("near and far trees keep the same seasonal palette while zooming", async t => {
  pinLook("detailed");
  t.onTestFinished(() => pinLook(null));
  const map = amsterdam(), field = cityTreeField(map)!, planted = plantTrees(map);
  for (const kind of ["elm", "plane", "linden", "conifer", "willow", "poplar"]) {
    await loadTreeAsset(kind);
    const tree = planted.findIndex(item => item.kind === kind), start = tree * field.stride;
    const palette = field.instances(200).slice(start, start + field.stride);
    for (const lod of [TREE_FAR, TREE_NEAR, TREE_FAR]) {
      field.model(tree, lod, 200);
      assert.deepEqual(field.instances(200).slice(start, start + field.stride), palette, kind);
    }
  }
});
