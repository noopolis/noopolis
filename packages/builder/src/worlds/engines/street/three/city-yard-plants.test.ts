import { afterEach, beforeAll, expect, test } from "vitest";
import { pinLook } from "../../../core/index.ts";
import { pickTrees, TREE_CARD } from "../../../shared/three/index.ts";
import type { AxisView } from "../../../shared/layout/index.ts";
import type { CityMap, MapBuilding } from "../layout/city-map-data.ts";
import { decodeYards, encodeYards, packRgb } from "../layout/city-map-yards.ts";
import { yardPlantModel } from "./city-yard-plants.ts";
import { yardSkipMapTrees } from "./city-yard-trees.ts";
import { loadYardLook, yardLook } from "./city-yards-late.ts";

const green = packRgb(36, 56, 30);
const yards = decodeYards(encodeYards({
  attribution: "",
  patches: [{ surface: "lawn", color: green, angleDeg: 0, role: 1, rings: [[[0, 0], [20, 0], [20, 20], [0, 20]]] }],
  dividers: [{ kind: "hedge-deciduous", heightDm: 20, color: green, points: [[0, 8], [8, 8]] }, { kind: "wood-fence", heightDm: 18, color: green, points: [[8, 0], [8, 8]] }],
  sheds: [], props: [],
  trees: [{ at: [4, 4], kind: "linden", heightM: 12, widthTenths: 7 }],
  // One in the border of the hedge, one by the fence, and a lone one in the middle, which is left out.
  shrubs: [[2, 7.4], [7.4, 2], [4, 2]].map((at) => ({ at: at as [number, number], radiusDm: 9, heightDm: 10, evergreen: true, color: green })),
}));
const house = { index: 0, rings: [[[14, 14], [18, 14], [18, 18], [14, 18]]], use: "house", top: 4, base: 0 } as unknown as MapBuilding;
const map = {
  city: "amsterdam", buildings: [house], yards, hasTerrain: false, groundOffset: () => 0,
  buildingsNear: (x: number, z: number) => x > 12 && z > 12 ? [house] : [],
  // In the open, 4.3 m from a yard tree, 2 m from it, and in a house.
  trees: [[10, 12], [5.8, 4], [4.8, 4], [16, 16]],
} as unknown as CityMap;

beforeAll(loadYardLook);
afterEach(() => pinLook("current"));

test("the Detailed look keeps each tree of a yard, but not twice and not in a house", () => {
  pinLook("current");
  expect([...yardSkipMapTrees(map)!].sort()).toEqual([0, 1, 2, 3]);
  pinLook("detailed");
  expect([...yardSkipMapTrees(map)!].sort()).toEqual([2, 3]);
});

test("hedges and bushes stand among the trees in the Detailed look alone, with their own model from near and far", () => {
  pinLook("current");
  expect(yardLook(map)).toBeUndefined();
  pinLook("detailed");
  const plants = yardLook(map)!.cityYardPlants(map)!, view = (scale: number): AxisView => ({ right: [1, 0, 0], down: [0, 0, 1], front: [0, 1, 0], scale, ox: 400, oy: 400, w: 800, h: 800 });
  expect(plants.count).toBeGreaterThan(10);
  for (const [scale, near] of [[40, true], [10, false]] as const) {
    const { groups } = pickTrees(plants, view(scale), new Set(), 170, null);
    expect(groups.some(({ model }) => model === TREE_CARD)).toBe(false);
    expect(groups.find(({ model }) => model === yardPlantModel("hedge", near))!.trees.length).toBe(plants.count - 2);
    expect(groups.reduce((sum, { trees }) => sum + trees.length, 0)).toBe(plants.count);
  }
  expect(pickTrees(plants, view(3), new Set(), 170, null).groups).toHaveLength(0);
});

test("a plant is light: leaf planes over a closed core, at most 110 triangles near and 60 far", () => {
  for (const model of ["hedge", "bush-0", "bush-1", "bush-2", "bush-2-0", "bush-2-2"] as const) {
    const [near, far] = [yardPlantModel(model, true), yardPlantModel(model, false)];
    expect(near.length / 18).toBeLessThanOrEqual(110);
    expect(far.length / 18).toBeLessThanOrEqual(60);
    // A leaf spray carries its number of leaves a side; a core face is solid.
    for (let i = 5; i < near.length; i += 6) expect(near[i] === 1 || near[i]! >= 2 + 16 * 3).toBe(true);
  }
});

test("a tall shrub is uneven, with leaves down to the ground, and at most 150 triangles", () => {
  const mesh = yardPlantModel("bush-3", true), reach = new Map<number, number>();
  expect(mesh.length / 18).toBeLessThanOrEqual(150);
  let low = 1;
  for (let i = 0; i < mesh.length; i += 6) {
    const [x, y, z] = [mesh[i]!, mesh[i + 1]!, mesh[i + 2]!], side = Math.floor((Math.atan2(z, x) / Math.PI + 1) * 4);
    low = Math.min(low, y);
    reach.set(side, Math.max(reach.get(side) ?? 0, Math.hypot(x, z)));
  }
  expect(low).toBeLessThan(0.02);
  expect(Math.max(...reach.values()) / Math.min(...reach.values())).toBeGreaterThan(1.1);
});

test("a leaf keeps its size whatever the size of the bush, from 3 to 7 cm, and to 10 cm on a tall shrub", () => {
  for (const [model, metres] of [["bush-0", 0.75], ["bush-1", 1.15], ["bush-2", 1.8], ["bush-3", 3]] as const) {
    const mesh = yardPlantModel(model, true);
    for (let i = 0; i < mesh.length; i += 36) {
      const leaves = Math.floor(mesh[i + 5]! / 16);
      if (leaves < 3) continue;
      const wide = Math.hypot(...[0, 1, 2].map((k) => mesh[i + 6 + k]! - mesh[i + k]!)) * metres / leaves;
      expect(wide).toBeGreaterThan(0.03);
      expect(wide).toBeLessThan(metres > 2.4 ? 0.1 : 0.07);
    }
  }
});
