import { afterEach, beforeAll, beforeEach, expect, test } from "vitest";
import { pinLook } from "../../../core/index.ts";
import { trafficInstanceFloats, type TreeSource } from "../../../shared/three/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { decodeYards, encodeYards, type YardShrub, type YardTree } from "../layout/city-map-yards.ts";
import { provideStreetIndex, provideStreetTile, resetStreetTiles } from "../layout/city-street-tiles.ts";
import { decodeYardPlants, encodeYardPlants } from "../layout/city-yard-codes.ts";
import { cityYardTreeField } from "./city-yard-trees.ts";
import { loadYardLook, yardLook } from "./city-yards-late.ts";

const trees: YardTree[] = [{ at: [-90, 30.1], kind: "conifer", heightM: 28, widthRatio: 1.8 }, { at: [-60.3, 12.7], kind: "elm", heightM: 2, widthRatio: 0.6 }, { at: [-55, 8], kind: "elm", heightM: 4, widthRatio: 0.7 }];
const shrubs: YardShrub[] = [{ at: [-70.2, 40], radius: 0.9 / 2.4, height: 2 / 2.4, evergreen: true, color: [0, 0, 0] }];
const yards = decodeYards(encodeYards({ attribution: "", patches: [], dividers: [], sheds: [], trees: [], shrubs: [], props: [] }));
const map = { city: "amsterdam", buildings: [], yards, trees: [], hasTerrain: false, groundOffset: () => 0, buildingsNear: () => [] } as unknown as CityMap;
const base: TreeSource = { cells: [], count: 2, stride: trafficInstanceFloats, model: () => new Float32Array(6), instances: (day) => new Float32Array(2 * trafficInstanceFloats).fill(day) };

beforeAll(loadYardLook);
beforeEach(() => {
  pinLook("detailed");
  provideStreetIndex("amsterdam", { version: 2, unit: 2.4, tileSize: 48, origin: [-100, 0], tiles: ["0_0", "1_0"], sources: [] });
});
afterEach(() => { resetStreetTiles(); pinLook("current"); });

test("a tile's trees and bushes keep their place and size, in characters that JSON does not escape", () => {
  const codes = encodeYardPlants({ trees, shrubs }, -100, 0), back = decodeYardPlants(codes, -100, 0);
  expect(JSON.stringify(codes)).toHaveLength(codes.join("").length + 7);
  expect(codes.map((text) => text.length)).toEqual([15, 4]);
  for (const [i, tree] of trees.entries()) {
    const { at, ...size } = back.trees[i]!;
    expect(size).toEqual({ kind: tree.kind, heightM: tree.heightM, widthRatio: tree.widthRatio });
    for (const k of [0, 1] as const) expect(at[k]).toBeCloseTo(tree.at[k], 6);
  }
  expect(back.shrubs[0]!.radius).toBeCloseTo(shrubs[0]!.radius, 6);
  expect(back.shrubs[0]!.height).toBeCloseTo(shrubs[0]!.height, 6);
});

test("the plants of a tile join the trees when it arrives, behind them and in the same array", () => {
  const field = yardLook(map)!.withTileYards(map, base, cityYardTreeField), before = field.places!();
  provideStreetTile("amsterdam", 0, 0, { y: encodeYardPlants({ trees, shrubs }, -100, 0) });
  expect(field.places!()).not.toBe(before);
  expect(field.count).toBe(6);
  const data = field.instances(170);
  expect(data[trafficInstanceFloats]).toBe(170);
  expect(data[4 * trafficInstanceFloats]).toBeCloseTo(-70.2, 4);
  provideStreetTile("amsterdam", 1, 0, { y: encodeYardPlants({ trees: [], shrubs }, -52, 0) });
  field.places!();
  expect(field.count).toBe(7);
  expect(field.instances(170)[4 * trafficInstanceFloats]).toBeCloseTo(-70.2, 4);
  expect(field.cells.flatMap((cell) => [...cell.trees]).sort()).toEqual([2, 3, 4, 5, 6]);
});

test("a low tree is a shrub that needs no card, and only the question for the places looks for tiles", () => {
  const field = yardLook(map)!.withTileYards(map, base, cityYardTreeField);
  provideStreetTile("amsterdam", 0, 0, { y: encodeYardPlants({ trees, shrubs: [] }, -100, 0) });
  expect([field.count, field.cells.length]).toEqual([2, 0]);
  field.places!();
  expect(field.cells.filter((cell) => cell.own).flatMap((cell) => [...cell.trees])).toEqual([4]);
});

test("a bush under a crown has a cell of its own, which a view from high above leaves out", () => {
  const field = yardLook(map)!.withTileYards(map, base, cityYardTreeField), low = (x: number): YardShrub => ({ ...shrubs[0]!, at: [x, 30] });
  provideStreetTile("amsterdam", 0, 0, { y: encodeYardPlants({ trees: [trees[0]!], shrubs: [low(-89), low(-60)] }, -100, 0) });
  field.places!();
  expect(field.cells.filter((cell) => cell.own).map((cell) => [cell.underCrowns ?? false, ...cell.trees])).toEqual([[true, 3], [false, 4]]);
});

test("a small tree wholly under a higher crown goes with the bushes, one beside it stays", () => {
  const field = yardLook(map)!.withTileYards(map, base, cityYardTreeField), small = (x: number): YardTree => ({ at: [x, 30], kind: "elm", heightM: 5, widthRatio: 0.6 });
  provideStreetTile("amsterdam", 0, 0, { y: encodeYardPlants({ trees: [trees[0]!, small(-88), small(-65)], shrubs: [] }, -100, 0) });
  field.places!();
  expect(field.cells.map((cell) => [cell.underCrowns ?? false, ...cell.trees])).toEqual([[true, 3], [false, 2, 4]]);
});

test("only bushes deep under a much taller crown are marked underCrowns, not ones at the outer rim", () => {
  const field = yardLook(map)!.withTileYards(map, base, cityYardTreeField);
  // Tree at (-90, 30.1), height 12 m (5 u), width 0.8 -> crown radius ~2 u; rim bush at 1.6 u must stay open, core bush at 0.3 u is covered.
  const canopy: YardTree = { at: [-90, 30.1], kind: "elm", heightM: 12, widthRatio: 0.8 };
  const core: YardShrub = { ...shrubs[0]!, at: [-89.7, 30.1] };
  const rim: YardShrub = { ...shrubs[0]!, at: [-88.4, 30.1] };
  provideStreetTile("amsterdam", 0, 0, { y: encodeYardPlants({ trees: [canopy], shrubs: [core, rim] }, -100, 0) });
  field.places!();
  expect(field.cells.filter((cell) => cell.own).map((cell) => [cell.underCrowns ?? false, ...cell.trees])).toEqual([[true, 3], [false, 4]]);
});

test("tiled yards keep aerial tree mesh limits bounded on computers and phones", () => {
  const field = yardLook(map)!.withTileYards(map, base, cityYardTreeField);
  expect(field.limitFromAbove ?? 128).toBeLessThanOrEqual(32);
  expect(field.phoneLimitFromAbove ?? 128).toBeLessThanOrEqual(8);
  expect(field.screenPointsFromAbove).toBeDefined();
});
