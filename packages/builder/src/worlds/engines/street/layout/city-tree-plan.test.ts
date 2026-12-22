import assert from "node:assert/strict";
import { test } from "vitest";
import { CITY_UNIT } from "./city-map-format.ts";
import type { CityMap } from "./city-map-data.ts";
import { leafState, plantTree, treeId } from "./city-tree-plan.ts";
import { treeKindOf, registerHeightM, type TreeKind } from "./city-tree-species.ts";

type Spot = readonly [number, number, TreeKind, number];
const mapOf = (spots: readonly Spot[]): CityMap => ({
  trees: spots.map(([x, z]) => [x, z]), treeKinds: spots.map((s) => s[2]), treeHeights: spots.map((s) => s[3]), hasTerrain: false,
}) as unknown as CityMap;

test("a tree's species and variation follow from its place alone, wherever it sits in the map", () => {
  const elm: Spot = [12.3, -40.1, "elm", 14], plane: Spot = [12.3, -38.1, "plane", 21];
  const alone = plantTree(mapOf([elm]), 0), among = plantTree(mapOf([plane, [99, 1, "linden", 0], elm]), 2);
  assert.deepEqual(among, alone);
  assert.equal(alone.kind, "elm");
  assert.equal(alone.id, treeId(12.3, -40.1));
  const neighbour = plantTree(mapOf([plane]), 0);
  assert.notDeepEqual([neighbour.height, neighbour.width, neighbour.turn, neighbour.tint], [alone.height, alone.width, alone.turn, alone.tint]);
});

test("a tree stands within its register height class, and a tree the register does not know is a garden kind by its seed", () => {
  const spots: Spot[] = Array.from({ length: 200 }, (_, i) => [i * 3.1, i * -1.7, i % 2 ? "plane" : "unknown", i % 2 ? 21 : 0]);
  const map = mapOf(spots), kinds = new Set<string>();
  spots.forEach((spot, i) => {
    const tree = plantTree(map, i);
    if (spot[2] === "plane") {
      assert.equal(tree.kind, "plane");
      assert.ok(tree.height * CITY_UNIT >= 21 * .88 - 1e-9 && tree.height * CITY_UNIT <= 21 * 1.12 + 1e-9);
    } else kinds.add(tree.kind);
    assert.deepEqual(plantTree(map, i), tree);
  });
  assert.ok(kinds.size >= 4, "unknown trees spread over the garden kinds");
  assert.ok(!kinds.has("unknown"));
});

test("leaves follow the year: an elm is bare in winter, full in summer and turns in autumn; a conifer stays full", () => {
  const map = mapOf([[0, 0, "elm", 14], [5, 5, "conifer", 0]]), elm = plantTree(map, 0), pine = plantTree(map, 1);
  assert.equal(leafState(elm, 20).stage, "bare");
  assert.equal(leafState(elm, 200).stage, "full");
  assert.equal(leafState(elm, 350).stage, "bare");
  const july = leafState(elm, 200).leaf, october = leafState(elm, 310).leaf;
  assert.ok(october[0] > july[0] * 1.3, "autumn leaves are warmer");
  for (const day of [1, 100, 200, 300, 365]) assert.equal(leafState(pine, day).stage, "full");
  assert.ok(leafState(pine, 80).leaf[1] < leafState(pine, 200).leaf[1] * 0.85, "winter conifers stay dark pine-slate");
});

test("register names and height classes read as kinds and metres", () => {
  assert.equal(treeKindOf("Ulmus hollandica 'Vegeta'"), "elm");
  assert.equal(treeKindOf("Platanus x hispanica"), "plane");
  assert.equal(treeKindOf("Onbekend"), "unknown");
  assert.equal(treeKindOf(""), "unknown");
  assert.equal(registerHeightM("d. 12 tot 15 m."), 13.5);
  assert.equal(registerHeightM("Onbekend"), 0);
});

test("southern spring flowers and density follow the tree through a page change", () => {
  const spot: Spot = [-32.7, -341.4, "jacaranda", 8];
  const tree = plantTree({ ...mapOf([spot]), city: "buenos-aires" }, 0);
  assert.deepEqual(tree, plantTree({ ...mapOf([[0, 0, "pine", 0], spot]), city: "buenos-aires-almagro" }, 1));
  assert.ok(tree.density >= .84 && tree.density <= 1.12);
  assert.equal(leafState(tree, 318).blossom, true);
  assert.equal(leafState(tree, 200).stage, "bare");
  assert.equal(leafState(tree, 25).stage, "full");
  assert.equal(treeKindOf("Jacaranda mimosifolia"), "jacaranda");
  assert.equal(treeKindOf("Ceiba speciosa"), "silk-floss");
  assert.equal(treeKindOf("Handroanthus impetiginosus"), "lapacho");
  assert.equal(treeKindOf("Pinus pinea"), "umbrella");
});

test("unsurveyed trees draw local kinds, measured trees always win", () => {
  const map = { ...mapOf(Array.from({ length: 60 }, (_, i) => [i, 0, "unknown", 0])), city: "rome" };
  const planted = map.trees.map((_, i) => plantTree(map, i));
  assert.ok(planted.some((tree) => tree.kind === "umbrella"));
  assert.ok(planted.some((tree) => tree.kind === "cypress"));
  assert.ok(new Set(planted.map((tree) => tree.density)).size > 55);
  assert.equal(plantTree({ ...map, treeKinds: ["birch"] }, 0).kind, "birch");
});

test("european summer foliage stays muted olive to grey-green rather than neon yellow-green", () => {
  for (const kind of ["elm", "plane", "linden", "maple", "ash", "birch", "blossom", "oak", "beech", "willow", "poplar", "robinia"] as const) {
    const tree = plantTree(mapOf([[0, 0, kind, 14]]), 0);
    const [r, g, b] = leafState(tree, 225).leaf;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const sat = max > 0 ? (max - min) / max : 0;
    assert.ok(g > r && g > b, `${kind} stays green`);
    assert.ok(sat < 0.28, `${kind} summer saturation ${sat.toFixed(3)} stays muted`);
    assert.ok(b >= r * 0.78, `${kind} avoids yellow-green cast (r=${r.toFixed(3)}, b=${b.toFixed(3)})`);
  }
});
