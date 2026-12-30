import assert from "node:assert/strict";
import { afterEach, test, vi } from "vitest";
import type { AxisView } from "../../../shared/layout/index.ts";
import { MapTiles } from "../../../shared/three/index.ts";
import { pinLook } from "../../../core/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { STREET_ASSET_KINDS } from "../layout/city-map-street.ts";
import { decodeYards, encodeYards } from "../layout/city-map-yards.ts";
import { provideStreetIndex, provideStreetTile, resetStreetTiles, streetIndex } from "../layout/city-street-tiles.ts";
import { streetFurniture } from "../view/street-opening.ts";
import { cityBackdrop } from "./city-backdrop.ts";
import { CONCRETE_PAVERS } from "./city-ground-layers.ts";
import { loadYardLook, yardLook } from "./city-yards-late.ts";

const gates = vi.hoisted(() => ({
  holdNear: false,
  release: [] as (() => void)[],
}));

vi.mock("#body-models", async (importOriginal) => {
  const actual = await importOriginal<{ loadModelFile: (name: string) => Promise<Uint8Array> }>();
  return {
    ...actual,
    async loadModelFile(name: string) {
      if (gates.holdNear && (name.endsWith("-mid") || name.endsWith("-near"))) {
        await new Promise<void>((resolve) => { gates.release.push(resolve); });
      }
      return actual.loadModelFile(name);
    },
  };
});

afterEach(() => {
  pinLook(null);
  resetStreetTiles();
  gates.holdNear = false;
  while (gates.release.length) gates.release.pop()!();
  vi.unstubAllGlobals();
});

function miniAmsterdam(): CityMap {
  const bounds: [number, number, number, number] = [0, 120, 0, 120];
  const houseboat = {
    index: 0,
    rings: [[[10, 10], [18, 10], [18, 14], [10, 14]] as [number, number][]],
    use: "houseboat" as const,
    roof: "flat" as const,
    top: 2,
    base: 0,
    year: 0,
    centre: [14, 12] as [number, number],
    box: [10, 18, 10, 14] as [number, number, number, number],
  };
  return {
    city: "amsterdam",
    attribution: "",
    bounds,
    outline: [[0, 0], [120, 0], [120, 120], [0, 120]],
    buildings: [houseboat],
    water: [],
    cover: [],
    ways: [
      { kind: "street", flags: 0, layer: 0, width: 4, points: [[10, 20], [40, 20]] },
      { kind: "street", flags: 0, layer: 0, width: 4, points: [[25, 8], [25, 36]] },
    ],
    rails: [],
    canals: [],
    trees: [],
    stops: [],
    furniture: [],
    barriers: [],
    buildingsNear: () => [houseboat],
    hasTerrain: false,
    maxGroundOffset: 0,
    groundOffset: () => 0,
    groundNormal: () => [0, 1, 0],
    terrainPlateaus: [],
  };
}

const viewAt = (scale: number, cx = 24, cz = 24): AxisView => ({
  right: [1, 0, 0], down: [0, 0, 1], front: [0, 1, 0], scale,
  ox: 100 - cx * scale, oy: 100 - cz * scale, w: 200, h: 200,
});

function hasConcreteGround(ground: Float32Array | null | undefined): boolean {
  if (!ground) return false;
  const [cr, cg, cb] = CONCRETE_PAVERS.color;
  for (let i = 0; i + 6 < ground.length; i += 7) {
    if (Math.abs(ground[i + 3]! - cr) < 1e-3 && Math.abs(ground[i + 4]! - cg) < 1e-3 && Math.abs(ground[i + 5]! - cb) < 1e-3) {
      return true;
    }
  }
  return false;
}

test("late Amsterdam street index and near assets repaint ground, drop map houseboats, expand canal boxes, and upgrade far props", async () => {
  vi.stubGlobal("location", { search: "" });
  pinLook(null);
  resetStreetTiles();
  gates.holdNear = true;

  const map = miniAmsterdam();
  const backdrop = cityBackdrop(map, new Set());
  const tiles = new MapTiles(backdrop.tiles, { slice: 1e9 });

  // Open far away before street.json or street assets exist.
  const far = viewAt(2);
  for (let i = 0; i < 6; i++) tiles.frame(far, 1e9, undefined, false);
  const initialGround = tiles.frame(far, 1e9, undefined, false).tiles.find((t) => t.level === 0)!;
  const initialHouse = tiles.frame(far, 1e9, undefined, false).tiles.find((t) => t.level === 2)!;
  assert.ok(initialGround, "ground tile built before street index arrives");
  assert.equal(hasConcreteGround(initialGround.take()?.ground), false, "before street index, ground uses default clinker");
  assert.ok(initialHouse && initialHouse.flats + initialHouse.facades > 0, "before BAG assets, map houseboat draws in house tile");
  assert.equal(backdrop.tiles.levels[3]!.box(1, 1), null, "canal-only detail slot 1_1 has no box before street index");

  // Street index arrives late with concrete pavers on both ways and canal slot 1_1.
  const bikeIdx = STREET_ASSET_KINDS.indexOf("bike-omafiets");
  provideStreetIndex("amsterdam", {
    version: 2,
    unit: 2.4,
    tileSize: 48,
    origin: [0, 0],
    tiles: ["0_0", "1_1"],
    sources: [],
    waySurfaces: "cc",
  });
  provideStreetTile("amsterdam", 0, 0, { k: [[bikeIdx, 2400, 2400, 0, 330]] });

  // Zoom in: far asset pack resolves first while mid and near are still in flight.
  const nearView = viewAt(16);
  for (let i = 0; i < 4; i++) tiles.frame(nearView, 1e9, undefined, true);
  // Wait for far pack to finish loading.
  for (let step = 0; step < 30; step++) {
    await new Promise((r) => setTimeout(r, 15));
    tiles.frame(nearView, 1e9, undefined, true);
    if (gates.release.length >= 2) break;
  }
  for (let i = 0; i < 4; i++) tiles.frame(nearView, 1e9, undefined, true);

  const afterIndex = tiles.frame(nearView, 1e9, undefined, true).tiles;
  const rebuiltGround = afterIndex.find((t) => t.level === 0)!;
  assert.notEqual(rebuiltGround, initialGround, "ground tile is rebuilt once street index arrives");
  assert.equal(hasConcreteGround(rebuiltGround.take()?.ground), true, "rebuilt ground carries surveyed concrete paving");
  assert.ok(backdrop.tiles.levels[3]!.box(1, 1) !== null, "canal-only detail slot 1_1 gains a box once street index arrives");

  const rebuiltHouse = afterIndex.find((t) => t.level === 2);
  assert.ok(!rebuiltHouse || rebuiltHouse.flats + rebuiltHouse.facades === 0, "map houseboat is removed once BAG assets arrive");

  const detailFarOnly = afterIndex.find((t) => t.level === 3 && t.column === 0 && t.row === 0)!;
  assert.ok(detailFarOnly && detailFarOnly.props.length > 0, "detail tile built with far pack");
  const bikeFarOnly = detailFarOnly.props.find((p) => p.roll !== undefined)!;
  assert.ok(bikeFarOnly, "bike prop emitted");
  assert.equal(bikeFarOnly.near, bikeFarOnly.far, "while near pack is in flight, prop.near fell back to far");

  // Now release mid and near packs and verify the detail tile rebuilds with the true near mesh.
  while (gates.release.length) gates.release.pop()!();
  for (let step = 0; step < 30; step++) {
    await new Promise((r) => setTimeout(r, 15));
    const frame = tiles.frame(nearView, 1e9, undefined, true);
    const updated = frame.tiles.find((t) => t.level === 3 && t.column === 0 && t.row === 0);
    if (updated && updated !== detailFarOnly) break;
  }
  const detailUpgraded = tiles.frame(nearView, 1e9, undefined, true).tiles.find((t) => t.level === 3 && t.column === 0 && t.row === 0)!;
  const bikeUpgraded = detailUpgraded.props.find((p) => p.roll !== undefined)!;
  assert.notEqual(detailUpgraded, detailFarOnly, "detail tile rebuilds once near assets arrive");
  assert.notEqual(bikeUpgraded.near, bikeUpgraded.far, "rebuilt detail tile uses real near mesh, not far fallback");
});

test("automatic Detailed Amsterdam keeps yard crowns by distance while deferring street.json, and applies late yard patches and houses", async () => {
  vi.stubGlobal("location", { search: "" });
  pinLook(null);
  resetStreetTiles();

  const emptyYards = encodeYards({ attribution: "", patches: [], dividers: [], sheds: [], trees: [], shrubs: [], props: [] });
  const house = {
    index: 0,
    rings: [[[12, 12], [20, 12], [20, 20], [12, 20]] as [number, number][]],
    use: "house" as const,
    roof: "flat" as const,
    top: 4,
    base: 0,
    year: 1900,
    centre: [16, 16] as [number, number],
    box: [12, 20, 12, 20] as [number, number, number, number],
  };
  const map: CityMap = {
    ...miniAmsterdam(),
    buildings: [house],
    buildingsNear: () => [house],
    trees: [[30, 30]],
    yards: decodeYards(emptyYards),
  };

  await streetFurniture("amsterdam");
  assert.equal(streetIndex("amsterdam"), undefined, "automatic Detailed defers street.json at opening");
  await loadYardLook();
  assert.ok(yardLook(map), "yardLook is active in automatic Detailed Amsterdam");

  const backdrop = cityBackdrop(map, new Set());
  const trees = backdrop.trees?.();
  assert.ok(trees, "Amsterdam keeps a tree field");
  assert.ok((trees.limitFromAbove ?? 128) <= 32, "aerial yard tree mesh cap holds in automatic Detailed");
  assert.ok((trees.phoneLimitFromAbove ?? 128) <= 8, "phone aerial yard tree mesh cap holds in automatic Detailed");
  assert.ok(trees.screenPointsFromAbove, "distance crown thresholds hold in automatic Detailed");

  const tiles = new MapTiles(backdrop.tiles, { slice: 1e9 });
  const nearView = viewAt(12, 16, 16);
  for (let i = 0; i < 6; i++) tiles.frame(nearView, 1e9, undefined, false);
  const beforeHouse = tiles.frame(nearView, 1e9, undefined, false).tiles.find((t) => t.level === 2)!;
  assert.ok(beforeHouse, "initial house tile drawn before street index arrives");

  const moreYards = encodeYards({
    attribution: "",
    patches: [{ rings: [[[22, 22], [28, 22], [28, 28], [22, 28]]], surface: "lawn", color: [0.3, 0.5, 0.2], angle: 0, role: 1, box: [22, 28, 22, 28] }],
    dividers: [], sheds: [], trees: [], shrubs: [], props: [],
  });
  provideStreetIndex("amsterdam", {
    version: 2,
    unit: 2.4,
    tileSize: 48,
    origin: [0, 0],
    tiles: ["0_0"],
    sources: [],
    yards: {
      more: moreYards,
      houses: [{ index: 0, ring: [[12, 12], [24, 12], [24, 24], [12, 24]], top: 7.5 }],
    },
  });
  for (let i = 0; i < 6; i++) tiles.frame(nearView, 1e9, undefined, true);
  const afterHouse = tiles.frame(nearView, 1e9, undefined, true).tiles.find((t) => t.level === 2)!;
  assert.notEqual(afterHouse, beforeHouse, "reshaped house tile rebuilds when late street index arrives");
});
