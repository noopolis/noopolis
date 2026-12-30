// 3D terrain mesh, subdivided cover polygons, arched bridge heights and hillside retaining substructures
// for real-city maps that carry DEM elevation data (map.hasTerrain === true). Flat cities never invoke these.
import { ancientFinishes } from "../layout/ancient-finishes.ts";
import { finishSteps, type WorkSteps } from "../../../core/index.ts";
import { CITY_UNIT, WAY_BRIDGE } from "../layout/city-map-format.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import type { CityMap, MapWay } from "../layout/city-map-data.ts";
import type { MapBox } from "../layout/city-map-buildings.ts";
import { areasOn } from "../layout/city-map-area.ts";
import { findCityById } from "../layout/city-registry.ts";
import { bridgeOffset, partsFromGround, signedDistanceToRing, subdivideLine, subdivideTriangle } from "../layout/city-map-terrain.ts";
import { terrainLayerLift } from "../layout/city-ground-level.ts";
import { inFootprint, type Point2 } from "../../../shared/layout/index.ts";
import { surfaceOf, FacadeStyle, packFacade } from "../../../shared/three/index.ts";
import { rgb, triangulate, wallLight, type BackdropSink, type FacadeSink, type GroundSink, type Rgb } from "./city-backdrop-sink.ts";
import type { Look } from "./city-ground-layers.ts";
import { streetCells } from "./city-terrain-streets.ts";

const PLINTH_STONE: Rgb = rgb("#9d917e");
const BASE_STEP = 6;
const COVER_STEP = 6;
const RIVERBED_DROP = 0.7;
const DATUM_WATER_MAX_OFFSET = 0.35;

/** Water polygons that sit at the map's water datum (rivers/lakes at WATER_Y, excluding elevated hillside streams). */
function datumWatersOf(map: CityMap): readonly (readonly (readonly Point2[])[])[] {
  return map.water.filter((rings) => {
    const outer = rings[0];
    if (!outer?.length) return false;
    let minH = Infinity;
    for (let i = 0; i < outer.length; i++) {
      const h = map.groundOffset(outer[i]![0], outer[i]![1]);
      if (h < minH) minH = h;
    }
    return minH < DATUM_WATER_MAX_OFFSET;
  });
}

function inWaterList(waters: readonly (readonly (readonly Point2[])[])[], x: number, z: number): boolean {
  for (let i = 0; i < waters.length; i++) {
    if (inFootprint([x, z], waters[i]!)) return true;
  }
  return false;
}

interface TerrainColors {
  base: Rgb;
  mid: Rgb;
  rock: Rgb;
  cliffSlope: number;
  maxOffset: number;
}

const lerpRgb = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

const smooth01 = (x: number): number => {
  const t = x < 0 ? 0 : x > 1 ? 1 : x;
  return t * t * (3 - 2 * t);
};

export function terrainColorSpec(map: CityMap, fallback: Rgb): TerrainColors | null {
  const style = findCityById(map.city)?.definition.terrain?.style;
  if (!style) return null;
  return {
    base: style.baseColor ? rgb(style.baseColor) : fallback,
    mid: style.midColor ? rgb(style.midColor) : fallback,
    rock: style.rockColor ? rgb(style.rockColor) : fallback,
    cliffSlope: style.cliffSlope ?? 0.42,
    maxOffset: Math.max(1, map.maxGroundOffset),
  };
}

export function vertexTerrainColor(h: number, n: readonly [number, number, number], spec: TerrainColors | null, fallback: Rgb): Rgb {
  if (!spec) return fallback;
  const elevT = smooth01((h / spec.maxOffset - 0.12) / 0.58);
  const baseCol = lerpRgb(spec.base, spec.mid, elevT);
  const slope = Math.hypot(n[0], n[2]) / Math.max(0.05, n[1]);
  const cliffT = smooth01((slope - spec.cliffSlope * 0.55) / Math.max(0.08, spec.cliffSlope * 0.75));
  return cliffT > 0 ? lerpRgb(baseCol, spec.rock, cliffT) : baseCol;
}

/** Small monotonic vertical lift per ground layer on 3D terrain so depth testing resolves overlaps cleanly without z-fighting. */
export { terrainLayerLift };

/** Ground elevation offset for a point along a way: smooth arched deck for bridges, DEM terrain height elsewhere. */
export function wayOffsetAt(way: MapWay, x: number, z: number, tAlongWay: number, map: CityMap): number {
  if (!map.hasTerrain) return 0;
  if ((way.flags & WAY_BRIDGE) && way.points.length >= 2) {
    return bridgeOffset(way.points[0]!, way.points.at(-1)!, tAlongWay, map.groundOffset, 0.55);
  }
  return map.groundOffset(x, z);
}

interface SampledVertex { x: number; y: number; z: number; color: Rgb; normal: readonly [number, number, number] }

function lerpVertex(a: SampledVertex, b: SampledVertex, t: number): SampledVertex {
  const nx = a.normal[0] + (b.normal[0] - a.normal[0]) * t;
  const ny = a.normal[1] + (b.normal[1] - a.normal[1]) * t;
  const nz = a.normal[2] + (b.normal[2] - a.normal[2]) * t;
  const inv = 1 / (Math.hypot(nx, ny, nz) || 1);
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
    color: lerpRgb(a.color, b.color, t),
    normal: [nx * inv, ny * inv, nz * inv],
  };
}

/**
 * Adaptive smooth-shaded terrain land mesh inside `box` (clamped to map.bounds).
 * Uses `BASE_STEP` on open slopes and refines up to 4x around declared landmarks and plateau cliffs,
 * with edge-snapped transitions so adjacent resolutions join seamlessly without T-junction cracks.
 */
export function drawTerrainLand(sink: GroundSink, layer: number, map: CityMap, box: readonly [number, number, number, number], look: Look, step = BASE_STEP): void {
  finishSteps(drawTerrainLandInSteps(sink, layer, map, box, look, step));
}

/** Adaptive smooth-shaded terrain land mesh built across yielded row bands so ground tiles respect frame slices. */
export function* drawTerrainLandInSteps(sink: GroundSink, layer: number, map: CityMap, box: readonly [number, number, number, number], look: Look, step = BASE_STEP,
  streets?: (box: MapBox) => boolean, squares?: (box: MapBox) => boolean): WorkSteps<void> {
  const [bl, br, bn, bf] = map.bounds;
  const l = Math.max(bl, box[0]), r = Math.min(br, box[1]);
  const n = Math.max(bn, box[2]), f = Math.min(bf, box[3]);
  if (r <= l || f <= n) return;
  const cols = Math.max(1, Math.ceil((r - l) / step));
  const rows = Math.max(1, Math.ceil((f - n) / step));
  const dx = (r - l) / cols, dz = (f - n) / rows;
  const surface = surfaceOf(look.surface);
  const colorSpec = terrainColorSpec(map, look.color);
  const city = findCityById(map.city);
  const landmarks = (city ? areasOn(city, map) : []).filter((a) => a.role === "landmark").map((a) => a.at);
  const plateaus = map.terrainPlateaus;
  const datumWater = datumWatersOf(map);
  const hasWater = datumWater.length > 0;
  const byStreets = streets && streetCells(map, streets, l, n, dx, dz, cols, rows, squares);
  const wantFine = !!byStreets || (city?.definition.terrain?.landmarkStep ?? BASE_STEP) < step || plateaus.length > 0 || hasWater;

  // Choose refinement level per base cell: 0 = 1x1, 1 = 2x2 (near landmarks/plateaus), 2 = 4x4 (across cliff rims & riverbanks).
  const levels = new Uint8Array(cols * rows);
  if (wantFine) {
    const lmReach = 28;
    for (let row = 0; row < rows; row++) {
      const z0 = n + row * dz, cz = z0 + 0.5 * dz;
      for (let col = 0; col < cols; col++) {
        const x0 = l + col * dx, cx = x0 + 0.5 * dx;
        let lvl = 0;
        if (hasWater) {
          const w00 = inWaterList(datumWater, x0, z0);
          const w10 = inWaterList(datumWater, x0 + dx, z0);
          const w01 = inWaterList(datumWater, x0, z0 + dz);
          const w11 = inWaterList(datumWater, x0 + dx, z0 + dz);
          const wc = inWaterList(datumWater, cx, cz);
          const anyWet = w00 || w10 || w01 || w11 || wc;
          const allWet = w00 && w10 && w01 && w11 && wc;
          if (anyWet && !allWet) lvl = 2;
        }
        for (const p of plateaus) {
          const pad = p.cliffWidth + Math.max(dx, dz) * 1.5;
          if (cx < p.box[0] - pad || cx > p.box[1] + pad || cz < p.box[2] - pad || cz > p.box[3] + pad) continue;
          const sd = signedDistanceToRing(cx, cz, p.ring);
          if (sd <= p.cliffWidth + Math.max(dx, dz)) {
            lvl = Math.max(lvl, sd >= -Math.max(dx, dz) * 1.2 ? 2 : 1);
          }
        }
        if (lvl === 0) {
          for (const [lx, lz] of landmarks) {
            if (Math.abs(cx - lx) <= lmReach && Math.abs(cz - lz) <= lmReach) {
              lvl = 1;
              break;
            }
          }
        }
        if (byStreets) lvl = Math.max(lvl, byStreets(col, row));
        levels[row * cols + col] = lvl;
      }
    }
    // Balance neighbor refinement difference to at most 1 so edge transitions stay clean.
    for (let pass = 0; pass < 2; pass++) {
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          const idx = row * cols + col;
          let cur = levels[idx]!;
          if (col > 0 && levels[idx - 1]! > cur + 1) cur = levels[idx - 1]! - 1;
          if (col + 1 < cols && levels[idx + 1]! > cur + 1) cur = levels[idx + 1]! - 1;
          if (row > 0 && levels[idx - cols]! > cur + 1) cur = levels[idx - cols]! - 1;
          if (row + 1 < rows && levels[idx + cols]! > cur + 1) cur = levels[idx + cols]! - 1;
          levels[idx] = cur;
        }
      }
    }
  }

  const sample = (x: number, z: number): SampledVertex => {
    const wet = hasWater && inWaterList(datumWater, x, z);
    const h = wet ? -RIVERBED_DROP : map.groundOffset(x, z);
    const normal = wet ? ([0, 1, 0] as const) : map.groundNormal(x, z);
    return { x, y: GROUND_Y + h, z, color: vertexTerrainColor(Math.max(0, h), normal, colorSpec, look.color), normal };
  };

  // Pre-sample base grid corners once so shared vertices are never evaluated twice.
  const baseW = cols + 1;
  const baseVerts: SampledVertex[] = new Array(baseW * (rows + 1));
  for (let row = 0; row <= rows; row++) {
    if (row > 0 && row % 8 === 0) yield;
    const z = n + row * dz;
    for (let col = 0; col <= cols; col++) baseVerts[row * baseW + col] = sample(l + col * dx, z);
  }
  yield;

  const emitTri = (a: SampledVertex, b: SampledVertex, c: SampledVertex): void => {
    sink.vertex(layer, a.x, a.y, a.z, a.color, surface, a.normal);
    sink.vertex(layer, b.x, b.y, b.z, b.color, surface, b.normal);
    sink.vertex(layer, c.x, c.y, c.z, c.color, surface, c.normal);
  };
  const emitQuad = (v00: SampledVertex, v10: SampledVertex, v11: SampledVertex, v01: SampledVertex): void => {
    emitTri(v00, v10, v11);
    emitTri(v00, v11, v01);
  };

  for (let row = 0; row < rows; row++) {
    if (row > 0 && row % 8 === 0) yield;
    for (let col = 0; col < cols; col++) {
      const idx = row * cols + col;
      const lvl = levels[idx]!;
      const c00 = baseVerts[row * baseW + col]!;
      const c10 = baseVerts[row * baseW + col + 1]!;
      const c01 = baseVerts[(row + 1) * baseW + col]!;
      const c11 = baseVerts[(row + 1) * baseW + col + 1]!;
      if (lvl === 0) {
        emitQuad(c00, c10, c11, c01);
        continue;
      }
      const sub = 1 << lvl; // 2 or 4
      // Past the tile's edge only the cells cut for their streets are known: the next tile finds the same ones.
      const beyond = (c: number, r: number): number => byStreets ? Math.min(byStreets(col, row), byStreets(c, r)) : 0;
      const levelN = row === 0 ? beyond(col, -1) : levels[idx - cols]!, levelS = row + 1 === rows ? beyond(col, rows) : levels[idx + cols]!;
      const levelW = col === 0 ? beyond(-1, row) : levels[idx - 1]!, levelE = col + 1 === cols ? beyond(cols, row) : levels[idx + 1]!;
      const snapN = levelN < lvl, snapS = levelS < lvl, snapW = levelW < lvl, snapE = levelE < lvl;
      // Also snap to tile edges when adjacent tile may be at level 0 so no seam opens between tiles.
      const edgeN = row === 0 && !levelN, edgeS = row + 1 === rows && !levelS;
      const edgeW = col === 0 && !levelW, edgeE = col + 1 === cols && !levelE;
      const gridW = sub + 1;
      const subV: SampledVertex[] = new Array(gridW * gridW);
      const x0 = l + col * dx, z0 = n + row * dz;
      for (let sr = 0; sr <= sub; sr++) {
        const tz = sr / sub;
        for (let sc = 0; sc <= sub; sc++) {
          const tx = sc / sub;
          let v: SampledVertex;
          if (sr === 0 && sc === 0) v = c00;
          else if (sr === 0 && sc === sub) v = c10;
          else if (sr === sub && sc === 0) v = c01;
          else if (sr === sub && sc === sub) v = c11;
          else if (sr === 0 && edgeN) v = lerpVertex(c00, c10, tx);
          else if (sr === sub && edgeS) v = lerpVertex(c01, c11, tx);
          else if (sc === 0 && edgeW) v = lerpVertex(c00, c01, tz);
          else if (sc === sub && edgeE) v = lerpVertex(c10, c11, tz);
          else v = sample(x0 + dx * tx, z0 + dz * tz);
          subV[sr * gridW + sc] = v;
        }
      }
      // Snap odd vertices along any edge bordering a 1-level coarser cell to eliminate T-junction cracks.
      if (snapN && !edgeN) for (let sc = 1; sc < sub; sc += 2) subV[sc] = lerpVertex(subV[sc - 1]!, subV[sc + 1]!, 0.5);
      if (snapS && !edgeS) for (let sc = 1; sc < sub; sc += 2) subV[sub * gridW + sc] = lerpVertex(subV[sub * gridW + sc - 1]!, subV[sub * gridW + sc + 1]!, 0.5);
      if (snapW && !edgeW) for (let sr = 1; sr < sub; sr += 2) subV[sr * gridW] = lerpVertex(subV[(sr - 1) * gridW]!, subV[(sr + 1) * gridW]!, 0.5);
      if (snapE && !edgeE) for (let sr = 1; sr < sub; sr += 2) subV[sr * gridW + sub] = lerpVertex(subV[(sr - 1) * gridW + sub]!, subV[(sr + 1) * gridW + sub]!, 0.5);

      for (let sr = 0; sr < sub; sr++) {
        for (let sc = 0; sc < sub; sc++) {
          emitQuad(
            subV[sr * gridW + sc]!,
            subV[sr * gridW + sc + 1]!,
            subV[(sr + 1) * gridW + sc + 1]!,
            subV[(sr + 1) * gridW + sc]!,
          );
        }
      }
    }
  }
}

/** Coarse subdivided fallback terrain mesh into a BackdropSink (used for the initial land surface & weather height). */
export function drawTerrainFallbackLand(sink: BackdropSink, map: CityMap, color: Rgb, step = 16): void {
  const [l, r, n, f] = map.bounds;
  const cols = Math.max(1, Math.ceil((r - l) / step));
  const rows = Math.max(1, Math.ceil((f - n) / step));
  const dx = (r - l) / cols, dz = (f - n) / rows;
  const datumWater = datumWatersOf(map);
  const hasWater = datumWater.length > 0;
  const landY = (x: number, z: number): number => GROUND_Y + (hasWater && inWaterList(datumWater, x, z) ? -RIVERBED_DROP : map.groundOffset(x, z));
  for (let row = 0; row < rows; row++) {
    const z0 = n + row * dz, z1 = n + (row + 1) * dz;
    for (let col = 0; col < cols; col++) {
      const x0 = l + col * dx, x1 = l + (col + 1) * dx;
      sink.quad(
        [x0, landY(x0, z0), z0],
        [x1, landY(x1, z0), z0],
        [x1, landY(x1, z1), z1],
        [x0, landY(x0, z1), z1],
        color,
      );
    }
  }
}

/** Draws a polygon with holes subdivided onto the 3D terrain surface so large squares and gardens hug hills cleanly. */
export function drawTerrainPolygon(
  sink: GroundSink,
  layer: number,
  rings: readonly (readonly Point2[])[],
  baseY: number,
  color: Rgb,
  surface: number,
  map: CityMap,
): void {
  const lift = terrainLayerLift(layer);
  const tris: [Point2, Point2, Point2][] = [];
  const bend = (p: Point2, q: Point2): boolean => partsFromGround(p, q, map.groundOffset, 0.018);
  for (const [a, b, c] of triangulate(rings)) subdivideTriangle(a, b, c, COVER_STEP, tris, 0, bend);
  for (const [a, b, c] of tris) {
    sink.triangle(
      layer,
      [a[0], baseY + lift + map.groundOffset(a[0], a[1]), a[1]],
      [b[0], baseY + lift + map.groundOffset(b[0], b[1]), b[1]],
      [c[0], baseY + lift + map.groundOffset(c[0], c[1]), c[1]],
      color,
      surface,
    );
  }
}

/** Draws blank masonry retaining substructure walls down from a hillside building's floor to the sloping ground below. */
export function drawBuildingPlinth(
  facades: FacadeSink,
  rings: readonly (readonly Point2[])[],
  floor: number,
  seed: number,
  map: CityMap,
  color: Rgb = PLINTH_STONE,
): void {
  if (!map.hasTerrain) return;
  const bury = 0.7 / CITY_UNIT, finish = ancientFinishes(map.city)?.foundation;
  const outer = rings[0];
  if (!outer || outer.length < 3) return;
  for (let i = 0; i < outer.length; i++) {
    const start = outer[i]!, end = outer[(i + 1) % outer.length]!;
    const pts = subdivideLine([start, end], 6);
    for (let j = 0; j + 1 < pts.length; j++) {
      const a = pts[j]!, b = pts[j + 1]!;
      const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
      if (len < 1e-6) continue;
      const ga = GROUND_Y + map.groundOffset(a[0], a[1]) - bury;
      const gb = GROUND_Y + map.groundOffset(b[0], b[1]) - bury;
      if (ga >= floor - 0.02 && gb >= floor - 0.02) continue;
      const loA = Math.min(ga, floor), loB = Math.min(gb, floor);
      const shade = 0.88 * wallLight(dz / len, -dx / len);
      const code = packFacade({ seed, style: FacadeStyle.blank, red: false, bay: 1, shade });
      const v = (p: Point2, y: number): void => facades.vertex(p[0], y, p[1], color, shade,
        finish ? Math.hypot(p[0] - start[0], p[1] - start[1]) : 0, finish ? y - floor : 0, floor - Math.min(loA, loB), code, finish);
      v(a, loA); v(b, loB); v(b, floor);
      v(a, loA); v(b, floor); v(a, floor);
    }
  }
}
