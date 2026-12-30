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

const BUSHES = ["bush-0", "bush-1", "bush-2", "bush-3", "bush-2-1", "bush-2-2"] as const;
const corners = (mesh: Float32Array): number[][] => Array.from({ length: mesh.length / 6 }, (_, i) => [...mesh.subarray(i * 6, i * 6 + 6)]);

test("a plant is light: leaf planes, a closed core and stems, at most 220 triangles near and 90 far", () => {
  for (const model of ["hedge", ...BUSHES] as const) {
    const [near, far] = [yardPlantModel(model, true), yardPlantModel(model, false)];
    expect(near.length / 18).toBeLessThanOrEqual(model === "hedge" ? 110 : 220);
    expect(far.length / 18).toBeLessThanOrEqual(90);
    // A leaf spray carries its number of leaves a side; a core face is solid, and a stem is wood.
    for (const [, , , , , kind] of corners(near)) expect(kind! <= 1 || kind! >= 2 + 16 * 3).toBe(true);
  }
});

test("no leaf plane of a hedge lies flat: from beside it the leaves on top would be stripes", () => {
  for (const near of [true, false]) {
    const points = corners(yardPlantModel("hedge", near));
    for (let i = 0; i < points.length; i += 3) if (points[i]![5]! >= 2) {
      const [a, b, c] = [points[i]!, points[i + 1]!, points[i + 2]!] as const, u = [0, 1, 2].map((k) => b[k]! - a[k]!), v = [0, 1, 2].map((k) => c[k]! - a[k]!);
      const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
      expect(Math.abs(n[1]!) / Math.hypot(...n)).toBeLessThan(0.86);
    }
  }
});

test("a bush stands in the grass: leaves and core reach the ground on every side", () => {
  for (const model of BUSHES) for (const near of [true, false]) {
    const low = new Array<number>(8).fill(1);
    for (const [x = 0, y = 0, z = 0, , , kind = 0] of corners(yardPlantModel(model, near))) {
      // The litter on the ground and the stems do not count.
      if (kind === 0 || y === 0.012) continue;
      const side = Math.min(7, Math.floor((Math.atan2(z, x) / Math.PI + 1) * 4));
      low[side] = Math.min(low[side]!, y);
    }
    for (const y of low) expect(y, model).toBeLessThan(0.016);
  }
});

test("the outline of a bush is uneven: the best ellipse leaves it by more than 6 percent", () => {
  for (const model of BUSHES) for (const turn of [0, 0.8, 1.6, 2.4]) {
    const points = corners(yardPlantModel(model, true)).map(([x = 0, y = 0, z = 0]) => [x * Math.cos(turn) + z * Math.sin(turn), y - 0.3] as const);
    // The outline from the side, as seen from its middle: how far the leaves reach in each direction.
    const reach = Array.from({ length: 32 }, (_, i) => {
      const u = (i + 0.5) / 32 * Math.PI, [c, s] = [Math.cos(u), Math.sin(u)];
      return { c, s, far: Math.max(...points.map(([x, y]) => Math.abs(-x * s + y * c) < 0.06 ? x * c + y * s : 0)) };
    });
    let best = Infinity;
    for (let a = 0.3; a < 0.9; a += 0.02) for (let b = 0.3; b < 0.9; b += 0.02) for (let x = -0.12; x <= 0.12; x += 0.04)
      best = Math.min(best, Math.max(...reach.map(({ c, s, far }) => Math.abs(Math.hypot((far * c - x) / a, far * s / b) - 1))));
    expect(best, model).toBeGreaterThan(0.06);
  }
});

test("a leaf keeps its size whatever the size of the bush, from 3 to 7 cm, and to 10 cm on a tall shrub", () => {
  for (const [model, metres] of [["bush-0", 0.75], ["bush-1", 1.15], ["bush-2", 1.8], ["bush-3", 3]] as const) {
    const mesh = yardPlantModel(model, true);
    for (let i = 0; i < mesh.length; i += 18) {
      const leaves = Math.floor(mesh[i + 5]! / 16);
      if (leaves < 3) continue;
      i += 18;
      const wide = Math.hypot(...[0, 1, 2].map((k) => mesh[i - 12 + k]! - mesh[i - 18 + k]!)) * metres / leaves;
      expect(wide).toBeGreaterThan(0.03);
      expect(wide).toBeLessThan(metres > 2.4 ? 0.1 : 0.07);
    }
  }
});

test("bush leaves keep a shade floor high enough to stay visible in daytime shadow", () => {
  for (const model of BUSHES) {
    let minShade = Infinity;
    for (const [, y = 0, , shade = 0, , kind = 0] of corners(yardPlantModel(model, true))) {
      if (kind < 2 || Math.abs(y - 0.012) < 1e-4) continue;
      minShade = Math.min(minShade, -shade);
    }
    expect(minShade, model).toBeGreaterThanOrEqual(0.85);
  }
});
