import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeAll, expect, test } from "vitest";
import { pinLook } from "../../../core/index.ts";
import { boxCells, inFootprint, type Point2 } from "../../../shared/layout/index.ts";
import { onWater } from "../layout/city-bridge-arches.ts";
import { cityMap, loadCityMap, type CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT, WAY_BRIDGE, WAY_TUNNEL, type RailKind } from "../layout/city-map-format.ts";
import { projectOnSegment } from "../layout/city-map-plane.ts";
import type { CityStreetIndexFile, CityStreetTileFile } from "../layout/city-map-street.ts";
import { DRIVABLE_WAYS, wayHalfWidth } from "../layout/city-map-way-width.ts";
import { provideStreetIndex, provideStreetTile, resetStreetTiles } from "../layout/city-street-tiles.ts";
import { housesOf, yardsOf } from "../layout/city-yards-detailed.ts";
import { backdropTrees } from "./city-backdrop-trees.ts";
import { joinedTrees } from "./city-paged-trees.ts";
import { cityTreeField } from "./city-tree-field.ts";
import { cityYardPlants } from "./city-yard-plants.ts";
import { cityYardTreeField, yardSkipMapTrees } from "./city-yard-trees.ts";
import { loadYardLook, yardLook } from "./city-yards-late.ts";

const amsDir = fileURLToPath(new URL("../../../../../../registry/cities/amsterdam/", import.meta.url));
const RAIL_HALF_M: Readonly<Record<RailKind, number>> = { rail: 1.6, metro: 1.4, tram: 1.2 };
const TRUNK_MIN_M = 0.5;

interface Segment { readonly a: Point2; readonly b: Point2; readonly half: number; readonly box: readonly [number, number, number, number] }

function segGrid(items: readonly Segment[]) {
  return boxCells(items, (s) => s.box, 16);
}

function makeSegment(a: Point2, b: Point2, half: number): Segment {
  return { a, b, half, box: [Math.min(a[0], b[0]) - half, Math.max(a[0], b[0]) + half, Math.min(a[1], b[1]) - half, Math.max(a[1], b[1]) + half] };
}

function obstacleCheckers(map: CityMap) {
  const roads: Segment[] = [], rails: Segment[] = [];
  for (const w of map.ways) {
    if (w.flags & (WAY_BRIDGE | WAY_TUNNEL) || !DRIVABLE_WAYS.has(w.kind)) continue;
    const half = wayHalfWidth(w);
    for (let i = 0; i + 1 < w.points.length; i++) roads.push(makeSegment(w.points[i]!, w.points[i + 1]!, half));
  }
  for (const r of map.rails) {
    if (r.flags & WAY_TUNNEL) continue;
    const half = Math.max(1.2, RAIL_HALF_M[r.kind] ?? 1.2) / CITY_UNIT;
    for (let i = 0; i + 1 < r.points.length; i++) rails.push(makeSegment(r.points[i]!, r.points[i + 1]!, half));
  }
  const roadGrid = segGrid(roads), railGrid = segGrid(rails);
  const hit = (grid: (x: number, z: number) => readonly Segment[], x: number, z: number): boolean =>
    grid(x, z).some(({ a, b, half, box: [l, r, n, f] }) => x >= l && x <= r && z >= n && z <= f && projectOnSegment([x, z], a, b).distance < half);
  return {
    onRoad: (x: number, z: number) => hit(roadGrid, x, z),
    onRail: (x: number, z: number) => hit(railGrid, x, z),
  };
}

beforeAll(async () => {
  await Promise.all([loadCityMap("amsterdam"), loadYardLook()]);
});

afterEach(() => {
  resetStreetTiles();
  pinLook("current");
});

test("shipped Amsterdam yards and street tiles put 0 plants in water, on streets, near rails, in houses, or in double trunks", () => {
  const map = cityMap("amsterdam");
  const idx = JSON.parse(readFileSync(join(amsDir, "street.json"), "utf8")) as CityStreetIndexFile;
  provideStreetIndex("amsterdam", idx);
  for (const key of idx.tiles) {
    const [col = 0, row = 0] = key.split("_").map(Number);
    const tile = JSON.parse(readFileSync(join(amsDir, "street", `${key}.json`), "utf8")) as CityStreetTileFile;
    provideStreetTile("amsterdam", col, row, tile);
  }

  pinLook("current");
  const baseSkip = yardSkipMapTrees(map) ?? new Set<number>();

  pinLook("detailed");
  const detailedSkip = yardSkipMapTrees(map) ?? new Set<number>();
  const street = cityTreeField(map, detailedSkip)!;
  const yard = cityYardTreeField(map)!;
  const plants = cityYardPlants(map)!;
  const joined = joinedTrees([street, yard, plants])!;
  const full = yardLook(map)!.withTileYards(map, joined, cityYardTreeField);
  full.places!();

  const data = full.instances(170);
  // One batch at a time must produce the same packed trees, shrubs and hedges as the direct build.
  const staged = backdropTrees(map);
  let batches = 0;
  while (!staged.prepareTrees!(0)) {
    if (++batches > 5000) throw new Error("Tree preparation did not finish");
  }
  expect(batches).toBeGreaterThan(10);
  const ready = staged.trees!()!;
  ready.places!();
  const packed = ready.instances(170);
  const bytes = (a: Float32Array) => Buffer.from(a.buffer, a.byteOffset, a.byteLength);
  expect(bytes(packed).equals(bytes(data))).toBe(true);
  expect(staged.trees!()).toBe(ready);

  const { onRoad, onRail } = obstacleCheckers(map);
  const houses = housesOf(map).filter((b) => !b.hidden && !b.outline && b.base <= 0.1);
  const houseGrid = boxCells(houses, (b) => b.box, 16);
  const sheds = yardsOf(map)!.sheds;
  const shedGrid = boxCells(sheds, (s) => s.box, 16);
  const inBuilding = (x: number, z: number): boolean =>
    houseGrid(x, z).some((b) => x >= b.box[0] && x <= b.box[1] && z >= b.box[2] && z <= b.box[3] && inFootprint([x, z], b.rings)) ||
    shedGrid(x, z).some((s) => x >= s.box[0] && x <= s.box[1] && z >= s.box[2] && z <= s.box[3] && inFootprint([x, z], [s.ring]));

  const yardStart = street.count;
  const plantsStart = street.count + yard.count;
  const tileStart = joined.count;

  interface PlacedTree { readonly id: number; readonly x: number; readonly z: number; readonly checked: boolean }
  const trees: PlacedTree[] = [];
  let inWater = 0, onStreet = 0, onTrack = 0, inHouse = 0;

  for (const cell of full.cells) {
    for (const id of cell.trees) {
      const at = id * full.stride, x = data[at]!, z = data[at + 2]!;
      const isRestoredMap = id < yardStart && baseSkip.has(id);
      const isYardOrTile = id >= yardStart;
      const isPlant = cell.own || (id >= plantsStart && id < tileStart);
      if (!isPlant) trees.push({ id, x, z, checked: isRestoredMap || isYardOrTile });
      if (!isRestoredMap && !isYardOrTile) continue;
      if (onWater(map, x, z)) inWater++;
      if (onRoad(x, z)) onStreet++;
      if (onRail(x, z)) onTrack++;
      if (inBuilding(x, z)) inHouse++;
    }
  }

  // Check every trunk pair under 0.5 m that involves a yard, tile, or restored map tree.
  const grid = new Map<number, PlacedTree[]>();
  const cellKey = (x: number, z: number): number => (Math.floor(x / 2) + 32768) * 65536 + (Math.floor(z / 2) + 32768);
  for (const t of trees) {
    const k = cellKey(t.x, t.z), list = grid.get(k);
    if (list) list.push(t);
    else grid.set(k, [t]);
  }
  let closePairs = 0;
  for (const a of trees) {
    const ix = Math.floor(a.x / 2), iz = Math.floor(a.z / 2);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      for (const b of grid.get((ix + dx + 32768) * 65536 + (iz + dz + 32768)) ?? []) {
        if (b.id <= a.id) continue;
        if (!a.checked && !b.checked) continue;
        if (Math.hypot(a.x - b.x, a.z - b.z) * CITY_UNIT < TRUNK_MIN_M) closePairs++;
      }
    }
  }

  expect({ inWater, onStreet, onTrack, inHouse, closePairs }).toEqual({
    inWater: 0, onStreet: 0, onTrack: 0, inHouse: 0, closePairs: 0,
  });
});

test("clearOfRoofs never steps a tree into water, onto a street, onto a tram rail, or into another trunk", () => {
  pinLook("detailed");
  const look = yardLook(cityMap("amsterdam"))!;
  const wall = { index: 0, rings: [[[-4, -2], [-0.2, -2], [-0.2, 2], [-4, 2]]], use: "house", top: 6, base: 0, box: [-4, -0.2, -2, 2] };
  const fake = {
    city: "amsterdam", buildings: [wall], hasTerrain: false, groundOffset: () => 0,
    buildingsNear: () => [wall], trees: [],
    yards: { shedsNear: () => [], sheds: [], patches: [], dividers: [], trees: [], shrubs: [], props: [], inPrivateYard: () => true },
    water: [[[[0.25, -3], [4, -3], [4, 3], [0.25, 3]]]],
    ways: [{ kind: "service", flags: 0, layer: 0, points: [[0.85, -3], [0.85, 3]] }],
    rails: [{ kind: "tram", flags: 0, points: [[0.7, -3], [0.7, 3]] }],
  } as unknown as CityMap;
  const placed = look.clearOfRoofs(fake, 0, 0, 4, 0.8);
  expect(placed).not.toBeNull();
  const [x, z] = placed!;
  expect(x).toBeLessThan(0.25);
  expect(onWater(fake, x, z)).toBe(false);
  expect(look.clearOfObstacles(fake, x, z)).toBe(true);
  // Stepping into an occupied trunk is also refused.
  expect(look.clearOfRoofs(fake, 0, 0, 4, 0.8, (px, pz) => Math.hypot(px, pz) < 0.25)).toBeNull();
});
