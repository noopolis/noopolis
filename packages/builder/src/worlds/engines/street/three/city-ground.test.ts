import { describe, expect, it } from "vitest";
import { cityById, cityIds } from "../layout/city-registry.ts";
import { waterLevel } from "../layout/city-canal-level.ts";
import { cityMap, boxOf, type CityMap, type MapCover, type MapWay } from "../layout/city-map-data.ts";
import { Surface, groundFloats, terrainGroundFloats } from "../../../shared/three/index.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { cityBackdrop } from "./city-backdrop.ts";
import { junctionCores } from "./city-junction-cores.ts";
import { DetailIndex } from "./city-detail-index.ts";
import { groundPalette, Layer } from "./city-ground-layers.ts";
import { drawGround } from "./city-ground.ts";
import { coverLookup, junctionsOf } from "./city-ground-ways.ts";

const real = cityMap("amsterdam");
// A map of only the given ways and cover.
const mapOf = (ways: MapWay[], cover: MapCover[] = []): CityMap => ({
  ...real, outline: [], water: [], cover, ways, rails: [], trees: [], furniture: [], barriers: [], buildings: [], buildingsNear: () => [],
});
const street = (points: Point2[]): MapWay => ({ kind: "street", flags: 0, layer: 0, points });
const footway = (points: Point2[]): MapWay => ({ kind: "footway", flags: 0, layer: 0, points });
const square = (kind: MapCover["kind"], [l, r, n, f]: [number, number, number, number]): MapCover =>
  ({ kind, rings: [[[l, n], [r, n], [r, f], [l, f]]], box: [l, r, n, f] });

// The ground of a whole map, drawn as one tile.
function ground(map: CityMap): { ground: Float32Array; layers: number[] } {
  const detail = new DetailIndex(map), all = (list: readonly unknown[]): number[] => list.map((_, i) => i);
  return drawGround(map, detail, { outline: false, water: [], cover: all(map.cover), ways: all(map.ways), rails: [],
    junctions: junctionsOf(map.ways), trees: [] }, coverLookup(map.cover));
}

const inTriangle = (x: number, z: number, a: Point2, b: Point2, c: Point2): boolean => {
  const side = (p: Point2, q: Point2): number => (q[0] - p[0]) * (z - p[1]) - (q[1] - p[1]) * (x - p[0]);
  const d1 = side(a, b), d2 = side(b, c), d3 = side(c, a);
  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
};

// The surface the renderer shows at a point: the last triangle over it, the layers drawn in order.
function surfaceAt({ ground: data }: { ground: Float32Array }, x: number, z: number): number | null {
  let found: number | null = null;
  for (let i = 0; i + 3 * groundFloats <= data.length; i += 3 * groundFloats) {
    const p = (k: number): Point2 => [data[i + k * groundFloats]!, data[i + k * groundFloats + 2]!];
    if (inTriangle(x, z, p(0), p(1), p(2))) found = Math.floor(data[i + 6]!);
  }
  return found;
}

it.each(cityIds())("selects the local modern finish and waterline for %s", (city) => {
  const { streetSurface: surface, trafficCity } = cityBackdrop({ ...mapOf([]), city }, new Set());
  expect(trafficCity).toBe(cityById(city).definition.era === "ancient" ? undefined : city);
  if (cityById(city).definition.era === "ancient") return expect(surface).toBeUndefined();
  const palette = groundPalette(city);
  expect(surface).toEqual({
    waterY: waterLevel(city), waterLayer: Layer.water, quayGreen: palette.quayShadow.color[1],
    dutchBrick: city === "amsterdam" || city === "amsterdam-ndsm",
    ...(city === "amsterdam" && { planarWater: true }),
  });
  expect(palette.quayShadow.color[1]).not.toBe(palette.water.color[1]);
});

describe("the Amsterdam ground", () => {
  it("lets a side street cut through the sidewalk it meets and runs the kerb on round the corner", () => {
    const drawn = ground(mapOf([street([[-20, 0], [20, 0]]), street([[0, 0], [0, 20]])]));
    // A two-way street with no mapped width is 2.1 units wide, its sidewalks 0.72.
    expect(surfaceAt(drawn, 0, 1.4)).toBe(Surface.clinker);
    expect(surfaceAt(drawn, 3, 1.4)).toBe(Surface.tiles);
    expect(surfaceAt(drawn, 1.4, 3)).toBe(Surface.tiles);
    expect(surfaceAt(drawn, 1.4, 1.4)).toBe(Surface.tiles);
    expect(surfaceAt(drawn, 3, 1.08)).toBe(Surface.kerb);
    expect(surfaceAt(drawn, 3, -1.4)).toBe(Surface.tiles);
    expect(surfaceAt(drawn, 5, 0)).toBe(Surface.clinker);
  });

  it("fills the outer corner of a turn between two streets with carriageway, sidewalk and kerb", () => {
    const drawn = ground(mapOf([street([[-20, 0], [0, 0]]), street([[0, 0], [0, 20]])]));
    expect(surfaceAt(drawn, 0.4, -0.4)).toBe(Surface.clinker);
    expect(surfaceAt(drawn, 1.4, -1.4)).toBe(Surface.tiles);
    expect(surfaceAt(drawn, 1.07, -0.5)).toBe(Surface.kerb);
    // The inner corner is the two streets' own.
    expect(surfaceAt(drawn, -0.4, 0.4)).toBe(Surface.clinker);
  });

  it("draws a footpath across a square as nothing and through a park as gravel", () => {
    const drawn = ground(mapOf([footway([[-20, 0], [20, 0]])], [square("square", [-20, -2, -5, 5]), square("grass", [2, 20, -5, 5])]));
    expect(surfaceAt(drawn, -10, 0)).toBe(Surface.setts);
    expect(surfaceAt(drawn, 10, 0)).toBe(Surface.gravel);
    expect(surfaceAt(drawn, 0, 0)).toBe(Surface.tiles);
  });

  it("builds whole triangles of finite numbers in layers that run in order to the end", () => {
    const backdrop = cityBackdrop(real, new Set());
    while (!backdrop.tiles.prepare!()) { /* index the map */ }
    const level = backdrop.tiles.levels[0]!, columns = Math.ceil(backdrop.tiles.width / level.size);
    let tiles = 0, checkedSteppedTile = false;
    for (let key = 0; key < columns * Math.ceil(backdrop.tiles.depth / level.size); key += 3) {
      const column = key % columns, row = Math.floor(key / columns), box = level.box(column, row);
      if (!box) continue;
      const { ground: data = new Float32Array(), layers = [] } = level.build(column, row);
      if (!checkedSteppedTile && data.length > 10_000) {
        const steps = level.buildInSteps!(column, row);
        let result = steps.next(), pauses = 0;
        while (!result.done) { pauses++; result = steps.next(); }
        if (pauses > 1) {
          expect(result.value.layers).toEqual(layers);
          expect(result.value.ground?.length).toBe(data.length);
          expect(result.value.ground?.every((v, i) => v === data[i])).toBe(true);
          checkedSteppedTile = true;
        }
      }
      expect(data.length % (3 * groundFloats)).toBe(0);
      expect(layers.at(-1)).toBe(data.length / groundFloats);
      for (let i = 1; i < layers.length; i++) expect(layers[i]!).toBeGreaterThanOrEqual(layers[i - 1]!);
      expect(data.every(Number.isFinite)).toBe(true);
      const [l, r, n, f] = boxOf(Array.from({ length: data.length / groundFloats }, (_, v): Point2 =>
        [data[v * groundFloats]!, data[v * groundFloats + 2]!]));
      expect([l >= box[0] - 1, r <= box[1] + 1, n >= box[2] - 1, f <= box[3] + 1]).toEqual([true, true, true, true]);
      tiles++;
    }
    expect(tiles).toBeGreaterThan(5);
    expect(checkedSteppedTile).toBe(true);
  });
});

it("leaves Pompeian cart paths open through the raised sidewalks at a four-way crossing", () => {
  const ways = [street([[-8, 0], [0, 0], [8, 0]]), street([[0, -8], [0, 0], [0, 8]])];
  const map = { ...mapOf(ways), city: "pompeii" }, palette = groundPalette(map.city);
  const index = new DetailIndex(map), junctions = junctionsOf(ways, palette, map.city);
  index.junctionCores = junctionCores(junctions, .75);
  const { ground: vertices, layers } = drawGround(map, index, {
    outline: false, water: [], cover: [], ways: [0, 1], rails: [], junctions, trees: [],
  }, () => undefined);
  // Only test the elevated geometry. Looking at the last triangle hides overlaid sidewalks.
  const raised = { ground: vertices.slice(layers[Layer.sidewalk]! * groundFloats, layers[Layer.minor]! * groundFloats) };
  for (const a of [-1.6, -1.1, 1.1, 1.6]) {
    expect(surfaceAt(raised, .28, a)).toBeNull();
    expect(surfaceAt(raised, a, -.28)).toBeNull();
  }
  expect(surfaceAt(raised, 4, 1.38)).toBe(Surface.slabs);
  expect(surfaceAt(raised, 4, 1.08)).toBe(Surface.kerb);
});

it("leaves the Tiber open where the water polygon closes outside the city", () => {
  const map = cityMap("rome"), [l, r, n, f] = map.bounds;
  const { ground, layers } = drawGround(map, new DetailIndex(map), {
    outline: false, water: [0], cover: [], ways: [], rails: [], junctions: [], trees: [],
  }, coverLookup(map.cover));
  const start = layers[Layer.quay]!, end = layers[Layer.quay + 1]!;
  expect(end).toBeGreaterThan(start);
  for (let i = start; i < end; i++) {
    const x = ground[i * terrainGroundFloats]!, z = ground[i * terrainGroundFloats + 2]!;
    expect(x >= l - 1 && x <= r + 1 && z >= n - 1 && z <= f + 1).toBe(true);
  }
});
