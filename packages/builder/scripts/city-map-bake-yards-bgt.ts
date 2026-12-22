// BGT geometry & spatial helpers for city-map-bake-yards.ts.
import { execFileSync } from "node:child_process";
import { pointInRing, ringArea, type Point2 } from "../src/worlds/shared/layout/index.ts";
import type { CityMap } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { CITY_UNIT } from "../src/worlds/engines/street/layout/city-map-format.ts";
import type { RawYardInput, YardShedRoof } from "../src/worlds/engines/street/layout/city-map-yards.ts";
import { wgsToRd } from "./city-map-bake-yards-fetch.ts";
import { deshadowRoofColor, hashInt, sampleNdsm, sampleRgb, simplifyLine, type TileRaster } from "./city-map-bake-yards-raster.ts";
import { polygonContainsPoint } from "./city-map-bake-yards-veg.ts";

export interface BoxRing { box: [number, number, number, number]; ring: Point2[] }

export function boxOfRing(ring: readonly Point2[]): [number, number, number, number] {
  let l = Infinity, r = -Infinity, n = Infinity, f = -Infinity;
  for (const [x, z] of ring) {
    if (x < l) l = x;
    if (x > r) r = x;
    if (z < n) n = z;
    if (z > f) f = z;
  }
  return [l, r, n, f];
}

export function inAnyBoxRing(list: readonly BoxRing[], sx: number, sz: number): boolean {
  for (const s of list) {
    if (sx >= s.box[0] && sx <= s.box[1] && sz >= s.box[2] && sz <= s.box[3] && pointInRing([sx, sz], s.ring)) return true;
  }
  return false;
}

const BRICK_WALLS = [0x6b4538, 0x5d3d32, 0x775143, 0x644338] as const;
const WOOD_WALLS = [0x3b3f36, 0x4c3f32, 0x43413d, 0x544537] as const;

export function extractBgtSheds(
  pands: readonly GeoFeature[],
  raster: TileRaster,
  map: CityMap,
  wgsToScene: (lon: number, lat: number) => Point2,
  rdToScene: (rx: number, ry: number) => Point2,
  seenSheds: Set<string>,
  tileSheds: BoxRing[],
  outSheds: RawYardInput["sheds"][number][],
): void {
  for (const f of pands) {
    for (const poly of extractPolygons(f.geometry)) {
      const outerWgs = poly[0];
      if (!outerWgs || outerWgs.length < 4) continue;
      const rdRing = outerWgs.slice(0, -1).map(([lon, lat]) => wgsToRd(lat, lon));
      const rdMidX = rdRing.reduce((s, p) => s + p[0], 0) / rdRing.length;
      const rdMidY = rdRing.reduce((s, p) => s + p[1], 0) / rdRing.length;
      if (rdMidX < raster.west || rdMidX > raster.east || rdMidY < raster.south || rdMidY > raster.north) continue;
      const sceneRing = simplifyLine(outerWgs.slice(0, -1).map(([lon, lat]) => wgsToScene(lon, lat)), 0.08, true);
      if (sceneRing.length < 3) continue;
      const c = ringCentroid(sceneRing);
      if (map.outline.length && !pointInRing(c, map.outline)) continue;
      const areaM2 = Math.abs(ringArea(sceneRing)) * CITY_UNIT * CITY_UNIT;
      if (areaM2 < 3.5 || areaM2 > 220) continue;
      const key = featureKey(f, c);
      if (seenSheds.has(key)) continue;

      let hits = 0, total = 0;
      const [minX, maxX] = [Math.min(...rdRing.map((p) => p[0])), Math.max(...rdRing.map((p) => p[0]))];
      const [minY, maxY] = [Math.min(...rdRing.map((p) => p[1])), Math.max(...rdRing.map((p) => p[1]))];
      const heights: number[] = [], roofRgbs: [number, number, number][] = [];
      const step = Math.max(0.5, Math.sqrt(areaM2 / 24));
      for (let rx = minX + step * 0.5; rx < maxX; rx += step) {
        for (let ry = minY + step * 0.5; ry < maxY; ry += step) {
          if (!pointInRing([rx, ry], rdRing)) continue;
          total++;
          const [sx, sz] = rdToScene(rx, ry);
          if (pointInMapBuilding(map, sx, sz)) hits++;
          const nh = sampleNdsm(raster, rx, ry);
          if (nh > 0.5 && nh < 12) heights.push(nh);
          roofRgbs.push(sampleRgb(raster.winterRgb, raster, rx, ry));
        }
      }
      if (total === 0 || hits / total >= 0.54) continue;
      seenSheds.add(key);
      heights.sort((a, b) => a - b);
      const hM = heights.length ? heights[Math.floor(heights.length * 0.82)]! : 2.8;
      if (hM < 1.7 || hM > 8.0) continue;
      const p50 = heights.length ? heights[Math.floor(heights.length * 0.5)]! : hM;
      const p95 = heights.length ? heights[Math.floor(heights.length * 0.95)]! : hM;
      const roof: YardShedRoof = p95 - p50 > 0.65 && areaM2 > 7 ? "pitched" : "flat";
      const seed = hashInt(Math.round(c[0] * 100) ^ Math.round(c[1] * 100));
      const wallColor = areaM2 >= 12 || hM >= 3.3 ? BRICK_WALLS[seed % BRICK_WALLS.length]! : WOOD_WALLS[seed % WOOD_WALLS.length]!;
      tileSheds.push({ box: boxOfRing(sceneRing), ring: sceneRing });
      outSheds.push({ heightDm: Math.round(hM * 10), roof, roofColor: deshadowRoofColor(roof, roofRgbs), wallColor, ring: sceneRing });
    }
  }
}

export interface GeoFeature {
  id?: string;
  properties?: Record<string, unknown>;
  geometry?: { type: string; coordinates: unknown };
}

export interface BgtBundle {
  onbegroeidterreindeel?: GeoFeature[];
  begroeidterreindeel?: GeoFeature[];
  scheiding_lijn?: GeoFeature[];
  scheiding_vlak?: GeoFeature[];
  pand?: GeoFeature[];
}

export const decodeJpegRgb = (filePath: URL): Uint8Array =>
  execFileSync(
    "ffmpeg",
    ["-v", "error", "-i", filePath.pathname, "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1"],
    { maxBuffer: 64 * 1024 * 1024 },
  );

export function extractPolygons(geom: GeoFeature["geometry"]): [number, number][][][] {
  if (!geom) return [];
  if (geom.type === "Polygon") return [geom.coordinates as [number, number][][]];
  if (geom.type === "MultiPolygon") return geom.coordinates as [number, number][][][];
  return [];
}

export function extractLines(geom: GeoFeature["geometry"]): [number, number][][] {
  if (!geom) return [];
  if (geom.type === "LineString") return [geom.coordinates as [number, number][]];
  if (geom.type === "MultiLineString") return geom.coordinates as [number, number][][];
  return [];
}

export function ringCentroid(ring: readonly Point2[]): Point2 {
  let x = 0, z = 0;
  for (const p of ring) { x += p[0]; z += p[1]; }
  return [x / Math.max(1, ring.length), z / Math.max(1, ring.length)];
}

export const median = (vals: number[]): number =>
  vals.length ? [...vals].sort((a, b) => a - b)[Math.floor(vals.length / 2)]! : 0;

export function pointInMapBuilding(map: CityMap, sx: number, sz: number): boolean {
  for (const b of map.buildingsNear(sx, sz, 0.2)) {
    if (!b.hidden && !b.outline && polygonContainsPoint([sx, sz], b.rings)) return true;
  }
  return false;
}

export function pointInMapWater(map: CityMap, sx: number, sz: number): boolean {
  for (const rings of map.water) if (polygonContainsPoint([sx, sz], rings)) return true;
  return false;
}

export function buildPointGrid(points: readonly Point2[], cell = 8): (sx: number, sz: number, distU: number) => boolean {
  const grid = new Map<string, Point2[]>();
  for (const t of points) {
    const k = Math.floor(t[0] / cell) + "," + Math.floor(t[1] / cell);
    const list = grid.get(k);
    if (list) list.push(t);
    else grid.set(k, [t]);
  }
  return (sx, sz, distU) => {
    const cx = Math.floor(sx / cell), cz = Math.floor(sz / cell);
    for (let i = cx - 1; i <= cx + 1; i++) {
      for (let j = cz - 1; j <= cz + 1; j++) {
        for (const t of grid.get(i + "," + j) ?? []) {
          if (Math.hypot(t[0] - sx, t[1] - sz) < distU) return true;
        }
      }
    }
    return false;
  };
}

export function featureKey(f: GeoFeature, fallback: Point2): string {
  const lid = f.properties?.lokaal_id ?? f.properties?.identificatie ?? f.id;
  return typeof lid === "string" && lid ? lid : `${Math.round(fallback[0] * 10)},${Math.round(fallback[1] * 10)}`;
}

/** Fast box-indexed water test for city-wide baking. */
export function buildWaterTester(map: CityMap): (sx: number, sz: number) => boolean {
  const items = map.water.map((rings) => {
    const outer = rings[0] ?? [];
    let l = Infinity, r = -Infinity, n = Infinity, f = -Infinity;
    for (const [x, z] of outer) {
      if (x < l) l = x;
      if (x > r) r = x;
      if (z < n) n = z;
      if (z > f) f = z;
    }
    return { rings, l, r, n, f };
  });
  return (sx, sz) => {
    for (const w of items) {
      if (sx >= w.l && sx <= w.r && sz >= w.n && sz <= w.f && polygonContainsPoint([sx, sz], w.rings)) return true;
    }
    return false;
  };
}
