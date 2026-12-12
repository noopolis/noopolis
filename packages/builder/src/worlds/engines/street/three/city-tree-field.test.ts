import assert from "node:assert/strict";
import { test } from "vitest";
import { cityMapFiles } from "#city-maps";
import { decodeCityMap } from "../layout/city-map-data.ts";
import { treeCodes } from "../layout/city-map-format.ts";
import { plantTrees } from "../layout/city-tree-plan.ts";
import { TREE_KINDS } from "../layout/city-tree-species.ts";
import { TREE_FAR, TREE_NEAR, loadTreeAsset } from "../../../shared/three/index.ts";
import { joinedTrees } from "./city-paged-trees.ts";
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
  for (let i = 0; i < model.length; i += 18) {
    const p = [0, 6, 12].map((o) => [model[i + o]!, model[i + o + 1]!, model[i + o + 2]!] as const);
    const edge = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
    const sides = [edge(p[0]!, p[1]!), edge(p[1]!, p[2]!), edge(p[2]!, p[0]!)], s = (sides[0]! + sides[1]! + sides[2]!) / 2;
    const area = Math.sqrt(Math.max(0, s * (s - sides[0]!) * (s - sides[1]!) * (s - sides[2]!))), longest = Math.max(...sides);
    assert.ok(longest >= 3 * (2 * area / longest), "triangle " + i / 18 + " is a sliver of a branch");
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
