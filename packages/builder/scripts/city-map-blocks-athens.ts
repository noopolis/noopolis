// Generates the historical residential courtyard-house blocks, Themistoclean Wall segments, Long Walls,
// trees and street furniture for Classical Athens (c. 400 BC). Pure data helper for athens-map-generate.ts.
import { CITY_UNIT } from "@noopolis/model";
import { encodeTerrain } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { createTerrainField, type TerrainPlateauSpec } from "../src/worlds/engines/street/layout/city-map-terrain.ts";
import { footprintOverlap } from "../src/worlds/shared/layout/footprint-overlap.ts";
import { ringArea } from "../src/worlds/shared/layout/footprint-geometry.ts";
import type { Point2 } from "../src/worlds/engines/street/layout/street-path-types.ts";

export interface RawBuilding {
  rings: Point2[][];
  use: "house" | "shop" | "church" | "civic" | "works" | "ruin";
  roof: "flat" | "gabled" | "hipped" | "pyramidal" | "round" | "unknown";
  heightM: number;
  baseM?: number;
  name?: string;
}

export interface RawWay {
  kind: "main" | "street" | "service" | "pedestrian" | "footway" | "steps";
  name?: string;
  widthM?: number;
  bridge?: boolean;
  points: Point2[];
}

export const m2u = (metres: number): number => metres / CITY_UNIT;

/** Counter-clockwise oriented rectangle centred at (cx, cz), width w along angle yaw, depth d across. */
export function rectRing(cx: number, cz: number, w: number, d: number, yaw = 0): Point2[] {
  const c = Math.cos(yaw), s = Math.sin(yaw), hw = w / 2, hd = d / 2;
  const pt = (u: number, v: number): Point2 => [cx + u * c - v * s, cz + u * s + v * c];
  // In XZ (+x east, +z south), (hw, -hd) -> (-hw, -hd) -> (-hw, hd) -> (hw, hd) has positive signed area (CCW in map convention).
  const ring: Point2[] = [pt(-hw, -hd), pt(-hw, hd), pt(hw, hd), pt(hw, -hd)];
  return ringArea(ring) >= 0 ? ring : ring.reverse();
}

/** Clockwise hole rectangle inside a courtyard house. */
export function holeRing(cx: number, cz: number, w: number, d: number, yaw = 0): Point2[] {
  return rectRing(cx, cz, w, d, yaw).reverse();
}

/** Counter-clockwise regular polygon centred at (cx, cz). */
export function polyRing(cx: number, cz: number, rx: number, rz: number, sides: number, yaw = 0): Point2[] {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const pts: Point2[] = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    const u = Math.cos(a) * rx, v = Math.sin(a) * rz;
    pts.push([cx + u * c - v * s, cz + u * s + v * c]);
  }
  return ringArea(pts) >= 0 ? pts : pts.reverse();
}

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

function pointSegDist(p: Point2, a: Point2, b: Point2): number {
  const dx = b[0] - a[0], dz = b[1] - a[1], len2 = dx * dx + dz * dz;
  if (len2 < 1e-9) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / len2));
  return Math.hypot(p[0] - (a[0] + dx * t), p[1] - (a[1] + dz * t));
}

export function ringHitsWays(ring: readonly Point2[], ways: readonly RawWay[], pad = 0.8): boolean {
  const [l, r, n, f] = boxOfRing(ring);
  const cx = (l + r) / 2, cz = (n + f) / 2;
  const pts = [...ring, [cx, cz] as Point2];
  for (const way of ways) {
    const half = m2u(way.widthM ?? 4.5) / 2 + pad;
    for (let i = 0; i + 1 < way.points.length; i++) {
      const a = way.points[i]!, b = way.points[i + 1]!;
      const wl = Math.min(a[0], b[0]) - half, wr = Math.max(a[0], b[0]) + half;
      const wn = Math.min(a[1], b[1]) - half, wf = Math.max(a[1], b[1]) + half;
      if (r < wl || l > wr || f < wn || n > wf) continue;
      for (const p of pts) if (pointSegDist(p, a, b) < half) return true;
    }
  }
  return false;
}

export function ringHitsBuildings(ring: readonly Point2[], existing: readonly RawBuilding[], pad = 0.25): boolean {
  const [l, r, n, f] = boxOfRing(ring);
  for (const b of existing) {
    if ((b.baseM ?? 0) > 1) continue;
    const outer = b.rings[0]!;
    const [bl, br, bn, bf] = boxOfRing(outer);
    if (r + pad < bl || l - pad > br || f + pad < bn || n - pad > bf) continue;
    if (footprintOverlap([ring], [outer]) > 0.05) return true;
    // Also reject near-touching corners within pad.
    for (const p of ring) {
      for (let i = 0; i < outer.length; i++) {
        if (pointSegDist(p, outer[i]!, outer[(i + 1) % outer.length]!) < pad) return true;
      }
    }
  }
  return false;
}

export function ringHitsRings(ring: readonly Point2[], forbidden: readonly (readonly Point2[])[]): boolean {
  const [l, r, n, f] = boxOfRing(ring);
  for (const fRing of forbidden) {
    const [fl, fr, fn, ff] = boxOfRing(fRing);
    if (r < fl || l > fr || f < fn || n > ff) continue;
    if (footprintOverlap([ring], [fRing]) > 0.05) return true;
  }
  return false;
}

/** Deterministic PRNG (Mulberry32) so map generation is 100% reproducible. */
export function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Adds ashlar curtain wall segments and square towers along a polyline, skipping gaps near gates/ways. */
export function addFortificationLine(
  buildings: RawBuilding[],
  points: readonly Point2[],
  ways: readonly RawWay[],
  options: { towerEvery: number; wallH?: number; towerH?: number; thickM?: number },
): void {
  const thick = m2u(options.thickM ?? 3.2), wallH = options.wallH ?? 7.6, towerH = options.towerH ?? 10.2;
  const towerSize = m2u(5.8);
  let distAcc = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i]!, b = points[i + 1]!;
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
    if (len < 1) continue;
    const yaw = Math.atan2(dz, dx);
    const segLen = Math.max(3, Math.min(9, len));
    const steps = Math.max(1, Math.round(len / segLen));
    const stepLen = len / steps;
    for (let k = 0; k < steps; k++) {
      const t = (k + 0.5) / steps;
      const cx = a[0] + dx * t, cz = a[1] + dz * t;
      distAcc += stepLen;
      const isTower = distAcc >= options.towerEvery;
      const w = isTower ? towerSize : Math.max(1.2, stepLen - 0.14);
      const d = isTower ? towerSize : thick;
      const ring = rectRing(cx, cz, w, d, yaw);
      if (ringHitsWays(ring, ways, 0.9) || ringHitsBuildings(ring, buildings, 0.08)) continue;
      if (isTower) distAcc = 0;
      buildings.push({
        rings: [ring],
        use: "civic",
        roof: "flat",
        heightM: isTower ? towerH : wallH,
      });
    }
  }
}

export interface QuarterSpec {
  id: string;
  bounds: readonly [number, number, number, number];
  yaw: number;
  courtyardChance: number;
  workshopChance: number;
  density: number;
}

/** Populates residential blocks of Classical Athenian pastas courtyard houses (oikoi) and workshops (ergasteria). */
export function populateCourtyardQuarters(
  buildings: RawBuilding[],
  trees: Point2[],
  ways: readonly RawWay[],
  forbidden: readonly (readonly Point2[])[],
  quarters: readonly QuarterSpec[],
  rng: () => number,
): void {
  for (const q of quarters) {
    const [x0, x1, z0, z1] = q.bounds;
    const stepX = 7.4, stepZ = 7.2;
    for (let x = x0 + 3.5; x < x1 - 3.5; x += stepX) {
      for (let z = z0 + 3.5; z < z1 - 3.5; z += stepZ) {
        if (rng() > q.density) continue;
        const jx = (rng() - 0.5) * 1.4, jz = (rng() - 0.5) * 1.4;
        const cx = x + jx, cz = z + jz;
        const yaw = q.yaw + (rng() - 0.5) * 0.14;
        const isCourtyard = rng() < q.courtyardChance;
        const w = m2u(isCourtyard ? 11.5 + rng() * 3.8 : 7.8 + rng() * 2.8);
        const d = m2u(isCourtyard ? 11.0 + rng() * 3.5 : 7.4 + rng() * 2.6);
        const outer = rectRing(cx, cz, w, d, yaw);
        if (ringHitsWays(outer, ways, 0.65)) continue;
        if (ringHitsRings(outer, forbidden)) continue;
        if (ringHitsBuildings(outer, buildings, 0.45)) continue;
        const isWork = !isCourtyard && rng() < q.workshopChance;
        const rings: Point2[][] = isCourtyard ? [outer, holeRing(cx, cz, w * 0.42, d * 0.42, yaw)] : [outer];
        buildings.push({
          rings,
          use: isWork ? "works" : "house",
          roof: isCourtyard ? "hipped" : "gabled",
          heightM: isCourtyard ? 6.0 + rng() * 1.3 : 4.8 + rng() * 1.5,
        });
        if (isCourtyard && rng() < 0.32) trees.push([cx, cz]);
      }
    }
  }
}

export interface RawDemGrid {
  bounds: [number, number, number, number];
  cols: number;
  rows: number;
  baseMeters: number;
  heightsDm: number[];
}

/** Bilinearly resamples a DEM grid in decimetres onto exact map `bounds` [left, right, near, far]. */
export function resampleDem(demRaw: RawDemGrid, bounds: readonly [number, number, number, number]): number[] {
  const [bl, br, bn, bf] = bounds;
  const [dl, dr, dn, df] = demRaw.bounds;
  const out: number[] = [];
  for (let r = 0; r < demRaw.rows; r++) {
    const z = bn + (bf - bn) * (r / Math.max(1, demRaw.rows - 1));
    const fz = Math.max(0, Math.min(demRaw.rows - 1, ((z - dn) / (df - dn)) * (demRaw.rows - 1)));
    const r0 = Math.min(demRaw.rows - 2, Math.floor(fz)), tr = fz - r0;
    for (let c = 0; c < demRaw.cols; c++) {
      const x = bl + (br - bl) * (c / Math.max(1, demRaw.cols - 1));
      const fx = Math.max(0, Math.min(demRaw.cols - 1, ((x - dl) / (dr - dl)) * (demRaw.cols - 1)));
      const c0 = Math.min(demRaw.cols - 2, Math.floor(fx)), tc = fx - c0;
      const i0 = r0 * demRaw.cols + c0, i1 = i0 + demRaw.cols;
      const h00 = demRaw.heightsDm[i0] ?? 0, h10 = demRaw.heightsDm[i0 + 1] ?? 0;
      const h01 = demRaw.heightsDm[i1] ?? 0, h11 = demRaw.heightsDm[i1 + 1] ?? 0;
      out.push(Math.round((h00 * (1 - tc) + h10 * tc) * (1 - tr) + (h01 * (1 - tc) + h11 * tc) * tr));
    }
  }
  return out;
}

/** Encodes the resampled DEM and creates the runtime terrain field (including declared plateaus) for building base baking. */
export function buildAthensTerrain(
  demRaw: RawDemGrid,
  bounds: [number, number, number, number],
  rawPlateaus: readonly { ring: readonly [number, number][]; elevationM: number; cliffWidthM?: number | undefined }[],
  project: (ll: readonly [number, number]) => Point2,
): { encoded: ReturnType<typeof encodeTerrain>; buildingBaseM: (outer: readonly Point2[]) => number } {
  const plateaus: TerrainPlateauSpec[] = rawPlateaus.map((p) => {
    const ring = p.ring.map((ll) => project(ll));
    return { ring, box: boxOfRing(ring), elevation: p.elevationM / CITY_UNIT, cliffWidth: (p.cliffWidthM ?? 6) / CITY_UNIT };
  });
  const encoded = encodeTerrain(demRaw.cols, demRaw.rows, resampleDem(demRaw, bounds));
  const field = createTerrainField(bounds, encoded, plateaus);
  const buildingBaseM = (outer: readonly Point2[]): number => {
    if (!outer.length) return 0;
    let sum = 0, max = -Infinity;
    for (const [x, z] of outer) {
      const h = field.offsetAt(x, z) * CITY_UNIT;
      sum += h;
      if (h > max) max = h;
    }
    const mean = sum / outer.length;
    return Math.round((0.5 * mean + 0.5 * max) * 10) / 10;
  };
  return { encoded, buildingBaseM };
}
