// Spatial registration (OSM to P-LOD affine fit), standing wall filtering, polygon overlap checks,
// and P-LOD inter-building street-width measurement for the Pompeii AD 79 map bake.
import { CITY_UNIT, type CityProjection } from "@noopolis/model";
import { WAY_SIDEWALK_LEFT, WAY_SIDEWALK_RIGHT, type WayKind } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { SIDEWALK_WIDTH } from "../src/worlds/engines/street/layout/city-map-way-width.ts";
import { ringArea } from "../src/worlds/shared/layout/footprint-geometry.ts";
import { footprintOverlap } from "../src/worlds/shared/layout/footprint-overlap.ts";
import {
  centroid, ensureCCW, projectLonLatRing, simplifyRing,
  type BakedBuilding, type BakedWay, type OsmData, type OsmRawElement, type P, type PbmpEntity,
} from "./city-map-bake-pompeii-data.ts";

export type Box = readonly [number, number, number, number];
export interface RingEntry { ring: readonly P[]; box: Box; area: number }

export interface Affine2D {
  ax: readonly [number, number, number];
  az: readonly [number, number, number];
  pairs: number;
  inliers: number;
  rmseM: number;
  medianShiftM: readonly [number, number];
}

const ROMAN_REGION: Readonly<Record<string, number>> = {
  I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9,
};
const FIORELLI_RE = /\(([IVX]+)\.(\d+)\.(\d+)\)/;
const SIDEWALK_M = SIDEWALK_WIDTH * CITY_UNIT;

export function ringBox(ring: readonly P[]): Box {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of ring) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  return [x0, x1, z0, z1];
}

export function boxesMeet(a: Box, b: Box, pad = 0): boolean {
  return a[0] <= b[1] + pad && a[1] >= b[0] - pad && a[2] <= b[3] + pad && a[3] >= b[2] - pad;
}

export function makeRingEntry(ring: readonly P[]): RingEntry {
  return { ring, box: ringBox(ring), area: ringArea(ring) };
}

export function applyAffinePoint(t: Affine2D, [x, z]: P): P {
  return [t.ax[0] * x + t.ax[1] * z + t.ax[2], t.az[0] * x + t.az[1] * z + t.az[2]];
}

export function applyAffineRing(t: Affine2D, ring: readonly P[]): P[] {
  return ring.map((p) => applyAffinePoint(t, p));
}

function solve3x3(m: readonly [number, number, number][], rhs: readonly [number, number, number]): [number, number, number] {
  const a = m.map((row, i) => [...row, rhs[i]!]);
  for (let col = 0; col < 3; col++) {
    let pivot = col;
    for (let r = col + 1; r < 3; r++) {
      if (Math.abs(a[r]![col]!) > Math.abs(a[pivot]![col]!)) pivot = r;
    }
    const tmp = a[col]!;
    a[col] = a[pivot]!;
    a[pivot] = tmp;
    const diag = a[col]![col]!;
    if (Math.abs(diag) < 1e-12) return [col === 0 ? 1 : 0, col === 1 ? 1 : 0, 0];
    for (let r = col + 1; r < 3; r++) {
      const f = a[r]![col]! / diag;
      for (let c = col; c < 4; c++) a[r]![c]! -= f * a[col]![c]!;
    }
  }
  const out: [number, number, number] = [0, 0, 0];
  for (let r = 2; r >= 0; r--) {
    let s = a[r]![3]!;
    for (let c = r + 1; c < 3; c++) s -= a[r]![c]! * out[c]!;
    out[r] = s / a[r]![r]!;
  }
  return out;
}

/** Solves a 2D affine transform mapping `src` points to `dst` points with median inlier rejection. */
export function solveRobustAffine(
  pairs: readonly { src: P; dst: P }[],
  inlierRadiusUnits = 3.0 / CITY_UNIT,
): Affine2D {
  if (pairs.length < 3) {
    return { ax: [1, 0, 0], az: [0, 1, 0], pairs: pairs.length, inliers: pairs.length, rmseM: 0, medianShiftM: [0, 0] };
  }
  const dxs = pairs.map((p) => p.dst[0] - p.src[0]).sort((a, b) => a - b);
  const dzs = pairs.map((p) => p.dst[1] - p.src[1]).sort((a, b) => a - b);
  const medDx = dxs[Math.floor(dxs.length / 2)]!;
  const medDz = dzs[Math.floor(dzs.length / 2)]!;
  const inliers = pairs.filter((p) => Math.hypot((p.dst[0] - p.src[0]) - medDx, (p.dst[1] - p.src[1]) - medDz) < inlierRadiusUnits);
  const used = inliers.length >= 6 ? inliers : pairs;
  let sxx = 0, sxz = 0, sx1 = 0, szz = 0, sz1 = 0, s11 = 0;
  let bx0 = 0, bx1 = 0, bx2 = 0, bz0 = 0, bz1 = 0, bz2 = 0;
  for (const { src: [x, z], dst: [tx, tz] } of used) {
    sxx += x * x; sxz += x * z; sx1 += x; szz += z * z; sz1 += z; s11 += 1;
    bx0 += x * tx; bx1 += z * tx; bx2 += tx;
    bz0 += x * tz; bz1 += z * tz; bz2 += tz;
  }
  const normal: [number, number, number][] = [[sxx, sxz, sx1], [sxz, szz, sz1], [sx1, sz1, s11]];
  const ax = solve3x3(normal, [bx0, bx1, bx2]);
  const az = solve3x3(normal, [bz0, bz1, bz2]);
  let sq = 0;
  for (const { src: [x, z], dst: [tx, tz] } of used) {
    const ex = (ax[0] * x + ax[1] * z + ax[2]) - tx;
    const ez = (az[0] * x + az[1] * z + az[2]) - tz;
    sq += ex * ex + ez * ez;
  }
  const rmseM = Math.sqrt(sq / used.length) * CITY_UNIT;
  return { ax, az, pairs: pairs.length, inliers: used.length, rmseM, medianShiftM: [medDx * CITY_UNIT, -medDz * CITY_UNIT] };
}

function osmRawPolygon(el: OsmRawElement, osm: OsmData, proj: CityProjection): P[] {
  let nodeIds: number[] = [];
  if (el.type === "way" && el.nodes && el.nodes.length >= 4 && el.nodes[0] === el.nodes.at(-1)) nodeIds = el.nodes;
  else if (el.type === "relation" && el.members) {
    const outer = el.members.find((m) => m.role === "outer" && m.type === "way");
    if (outer) nodeIds = osm.ways.get(outer.ref)?.nodes ?? [];
  }
  if (nodeIds.length < 3) return [];
  const lonLats = nodeIds.map((id) => osm.nodes.get(id)).filter((p): p is [number, number] => !!p);
  return ensureCCW(simplifyRing(projectLonLatRing(lonLats, proj), 0.14));
}

function areaCentroid(ring: readonly P[]): P {
  let a2 = 0, cx = 0, cz = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x0, z0] = ring[i]!, [x1, z1] = ring[(i + 1) % ring.length]!;
    const cross = x0 * z1 - x1 * z0;
    a2 += cross;
    cx += (x0 + x1) * cross;
    cz += (z0 + z1) * cross;
  }
  return Math.abs(a2) > 1e-9 ? [cx / (3 * a2), cz / (3 * a2)] : centroid(ring);
}

/** Fits an OSM-to-P-LOD affine transform from citywide Fiorelli-addressed polygons across all regiones. */
export function fitOsmToPlodAffine(props: readonly PbmpEntity[], osm: OsmData, proj: CityProjection): Affine2D {
  const propById = new Map<string, RingEntry>();
  for (const p of props) {
    const ring = simplifyRing(projectLonLatRing(p.ring, proj), 0.14);
    if (ring.length >= 3) propById.set(p.id, makeRingEntry(ring));
  }
  const minAreaUnits = 60 / (CITY_UNIT * CITY_UNIT);
  const pairs: { src: P; dst: P }[] = [];
  for (const el of osm.elements) {
    if (el.type === "node") continue;
    const match = FIORELLI_RE.exec(el.tags?.["name"] ?? "");
    if (!match) continue;
    const reg = ROMAN_REGION[match[1]!];
    if (!reg) continue;
    const pid = `r${reg}-i${match[2]}-p${match[3]}`;
    const pEntry = propById.get(pid);
    if (!pEntry) continue;
    const oRing = osmRawPolygon(el, osm, proj);
    if (oRing.length < 3) continue;
    const oEntry = makeRingEntry(oRing);
    if (oEntry.area < minAreaUnits || !boxesMeet(pEntry.box, oEntry.box)) continue;
    const inter = footprintOverlap([oEntry.ring], [pEntry.ring]);
    const union = oEntry.area + pEntry.area - inter;
    if (union <= 0 || inter / union < 0.2) continue;
    pairs.push({ src: areaCentroid(oEntry.ring), dst: areaCentroid(pEntry.ring) });
  }
  return solveRobustAffine(pairs);
}

/** True when `ring` overlaps any target polygon by more than `minArea` (or `minFraction * ringArea`). */
export function overlapsAnyPolygon(
  ring: readonly P[],
  targets: readonly RingEntry[],
  minArea = 0.15,
  minFraction = 0,
): boolean {
  const entry = makeRingEntry(ring);
  const thresh = Math.max(minArea, entry.area * minFraction);
  for (const t of targets) {
    if (!boxesMeet(entry.box, t.box)) continue;
    if (footprintOverlap([entry.ring], [t.ring]) > thresh) return true;
  }
  return false;
}

/**
 * Keeps fortification wall segments only where the wall stood clear of attested AD 79 parcels,
 * monuments, gates, towers and neighboring self-intersecting wall segments at tight corners.
 */
export function filterStandingWalls(
  wallSegments: readonly BakedBuilding[],
  protectedRings: readonly RingEntry[],
  maxOverlapUnits = 0.12,
): BakedBuilding[] {
  const kept: BakedBuilding[] = [];
  const keptEntries: RingEntry[] = [];
  for (const seg of wallSegments) {
    const ring = seg.rings[0];
    if (!ring || ring.length < 3) continue;
    const entry = makeRingEntry(ring);
    let blocked = false;
    for (const p of protectedRings) {
      if (!boxesMeet(entry.box, p.box)) continue;
      if (footprintOverlap([entry.ring], [p.ring]) > maxOverlapUnits) { blocked = true; break; }
    }
    if (blocked) continue;
    for (const prev of keptEntries) {
      if (!boxesMeet(entry.box, prev.box)) continue;
      if (footprintOverlap([entry.ring], [prev.ring]) > maxOverlapUnits) { blocked = true; break; }
    }
    if (blocked) continue;
    kept.push(seg);
    keptEntries.push(entry);
  }
  return kept;
}

/**
 * Drops isolated single-segment wall stubs left stranded where surrounding wall curtains were
 * removed for overbuilt AD 79 terrace houses or sanctuaries (e.g. Triangular Forum south cliff).
 */
export function dropIsolatedWallStubs(
  wallSegments: readonly BakedBuilding[],
  maxNeighborDist = 8,
): BakedBuilding[] {
  const centres = wallSegments.map((seg) => {
    const ring = seg.rings[0] ?? [];
    let x = 0, z = 0;
    for (const [px, pz] of ring) { x += px; z += pz; }
    return ring.length ? ([x / ring.length, z / ring.length] as P) : ([0, 0] as P);
  });
  return wallSegments.filter((_, i) => {
    const [cx, cz] = centres[i]!;
    for (let j = 0; j < centres.length; j++) {
      if (i !== j && Math.hypot(cx - centres[j]![0], cz - centres[j]![1]) <= maxNeighborDist) return true;
    }
    return false;
  });
}

function raySegmentHit(ox: number, oz: number, dx: number, dz: number, ax: number, az: number, bx: number, bz: number): number | null {
  const sx = bx - ax, sz = bz - az;
  const denom = dx * sz - dz * sx;
  if (Math.abs(denom) < 1e-9) return null;
  const qx = ax - ox, qz = az - oz;
  const t = (qx * sz - qz * sx) / denom;
  const u = (qx * dz - qz * dx) / denom;
  return t > 0 && u >= 0 && u <= 1 ? t : null;
}

function rayDistanceToRing(ox: number, oz: number, dx: number, dz: number, ring: readonly P[], maxDist: number): number {
  let best = maxDist;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
    const hit = raySegmentHit(ox, oz, dx, dz, a[0], a[1], b[0], b[1]);
    if (hit !== null && hit < best) best = hit;
  }
  return best;
}

export interface WidthMeasurementSummary {
  measuredWayCount: number; defaultWayCount: number; measuredStreetNames: string[]; defaultStreetNames: string[];
}

function quantile(values: readonly number[], q: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * q)))]!;
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** Converts a P-LOD wall-to-wall street width (metres) to baked carriageway/paving width (decimetres). */
export function measuredWayWidthDm(kind: WayKind, wallToWallM: number, fallbackDm: number): number {
  if (kind === "pedestrian") return Math.round(clamp(wallToWallM, 2.0, 12.2) * 10);
  if (kind === "main") return Math.round(clamp(wallToWallM - 2 * SIDEWALK_M, 2.4, 6.2) * 10);
  if (kind === "street") return Math.round(clamp(wallToWallM - 2 * SIDEWALK_M, 1.8, 4.2) * 10);
  return fallbackDm;
}

/**
 * Measures wall-to-wall street widths directly from P-LOD building polygons via perpendicular rays,
 * updating `ways[0..osmWayCount-1]` in place where >= 3 two-sided samples exist (per way or per named street).
 */
export function applyMeasuredStreetWidths(
  ways: BakedWay[],
  osmWayCount: number,
  buildingRings: readonly RingEntry[],
): WidthMeasurementSummary {
  const cellSize = 12;
  const grid = new Map<string, RingEntry[]>();
  for (const entry of buildingRings) {
    const [x0, x1, z0, z1] = entry.box;
    for (let cx = Math.floor(x0 / cellSize); cx <= Math.floor(x1 / cellSize); cx++) {
      for (let cz = Math.floor(z0 / cellSize); cz <= Math.floor(z1 / cellSize); cz++) {
        const key = `${cx},${cz}`;
        const bucket = grid.get(key);
        if (bucket) bucket.push(entry); else grid.set(key, [entry]);
      }
    }
  }
  const maxRay = 12 / CITY_UNIT;
  const minClear = 0.2 / CITY_UNIT;
  const maxCorridorM = 16;
  const stepUnits = 4 / CITY_UNIT;

  const queryNear = (x: number, z: number): RingEntry[] => {
    const cx = Math.floor(x / cellSize), cz = Math.floor(z / cellSize);
    const seen = new Set<RingEntry>();
    for (let ox = -1; ox <= 1; ox++) {
      for (let oz = -1; oz <= 1; oz++) {
        for (const e of grid.get(`${cx + ox},${cz + oz}`) ?? []) {
          if (x >= e.box[0] - maxRay && x <= e.box[1] + maxRay && z >= e.box[2] - maxRay && z <= e.box[3] + maxRay) seen.add(e);
        }
      }
    }
    return [...seen];
  };

  const waySamples: number[][] = [], wayClear: number[][] = [], waySideDiff: number[] = [];
  const byName = new Map<string, number[]>();
  for (let wi = 0; wi < osmWayCount; wi++) {
    const w = ways[wi]!, samples: number[] = [], clear: number[] = [];
    let sideSum = 0;
    if (w.kind === "main" || w.kind === "street" || w.kind === "pedestrian") {
      for (let i = 1; i < w.points.length; i++) {
        const a = w.points[i - 1]!, b = w.points[i]!;
        const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
        if (len < 1.2) continue;
        const nx = -dz / len, nz = dx / len, count = Math.max(1, Math.floor(len / stepUnits));
        for (let k = 1; k <= count; k++) {
          const t = k / (count + 1), px = a[0] + dx * t, pz = a[1] + dz * t;
          const near = queryNear(px, pz);
          let dL = maxRay, dR = maxRay;
          for (const e of near) {
            const hitL = rayDistanceToRing(px, pz, nx, nz, e.ring, dL);
            if (hitL < dL) dL = hitL;
            const hitR = rayDistanceToRing(px, pz, -nx, -nz, e.ring, dR);
            if (hitR < dR) dR = hitR;
          }
          const minSide = Math.min(dL, dR);
          if (minSide < maxRay && minSide > minClear) clear.push(minSide * 2 * CITY_UNIT);
          if (dL < maxRay && dR < maxRay && dL > minClear && dR > minClear) {
            const totalM = Math.min(dL + dR, 2 * minSide + 0.35) * CITY_UNIT;
            if (totalM <= maxCorridorM) { samples.push(totalM); sideSum += dL - dR; }
          }
        }
      }
    }
    waySamples.push(samples);
    wayClear.push(clear);
    waySideDiff.push(sideSum);
    if (w.name && samples.length) {
      const acc = byName.get(w.name);
      if (acc) acc.push(...samples); else byName.set(w.name, [...samples]);
    }
  }

  let measuredWayCount = 0, defaultWayCount = 0;
  const measuredNames = new Set<string>(), defaultNames = new Set<string>();
  for (let wi = 0; wi < osmWayCount; wi++) {
    const w = ways[wi]!;
    if (w.kind !== "main" && w.kind !== "street" && w.kind !== "pedestrian") continue;
    const own = waySamples[wi]!, clr = wayClear[wi]!;
    const named = w.name ? byName.get(w.name) ?? [] : [];
    const pool = own.length >= 2 ? own : named.length >= 3 ? named : [];
    if (pool.length >= 2) {
      let effM = quantile(pool, 0.2);
      if (clr.length >= 2) effM = Math.min(effM, quantile(clr, 0.2));
      if (w.kind === "street" && effM < 3.5) {
        w.kind = "pedestrian";
        w.flags &= ~(WAY_SIDEWALK_LEFT | WAY_SIDEWALK_RIGHT);
        w.widthDm = Math.round(clamp(effM - 0.15, 1.6, 3.3) * 10);
      } else if (w.kind === "street" && effM < 5.2 && (w.flags & (WAY_SIDEWALK_LEFT | WAY_SIDEWALK_RIGHT))) {
        const keep = waySideDiff[wi]! >= 0 ? WAY_SIDEWALK_LEFT : WAY_SIDEWALK_RIGHT;
        w.flags = (w.flags & ~(WAY_SIDEWALK_LEFT | WAY_SIDEWALK_RIGHT)) | keep;
        w.widthDm = Math.round(clamp(effM - SIDEWALK_M, 1.6, 3.4) * 10);
      } else {
        w.widthDm = measuredWayWidthDm(w.kind, effM, w.widthDm);
      }
      measuredWayCount++;
      if (w.name) measuredNames.add(w.name);
    } else {
      if (clr.length >= 2) w.widthDm = Math.min(w.widthDm, measuredWayWidthDm(w.kind, quantile(clr, 0.2), w.widthDm));
      defaultWayCount++;
      if (w.name) defaultNames.add(w.name);
    }
  }
  return {
    measuredWayCount, defaultWayCount,
    measuredStreetNames: [...measuredNames].sort(),
    defaultStreetNames: [...defaultNames].filter((n) => !measuredNames.has(n)).sort(),
  };
}
