// Optional smooth DEM terrain heightfield for real-city maps (layout layer, no three.js).
// Supports Catmull-Rom bicubic interpolation over the baked elevation grid, data-declared flat-topped
// rock plateaus and steep cliffs (city.json `terrain.plateaus`), and smooth surface normals.
// Flat cities omit `terrain` from map.json and use FLAT_TERRAIN (zero allocation, zero cost).
import { decodeTerrain } from "./city-map-format.ts";
import type { MapBox } from "./city-map-buildings.ts";
import type { Point2 } from "./street-path-types.ts";

export interface TerrainPlateauSpec {
  readonly ring: readonly Point2[];
  readonly box: MapBox;
  readonly elevation: number;
  readonly cliffWidth: number;
  readonly profile?: "smooth" | "linear" | undefined;
}

export interface TerrainField {
  readonly hasTerrain: boolean;
  readonly maxOffset: number;
  readonly plateaus: readonly TerrainPlateauSpec[];
  offsetAt(x: number, z: number): number;
  normalAt(x: number, z: number): readonly [number, number, number];
  ringRange(ring: readonly Point2[]): { min: number; max: number; mean: number };
}

const UP: readonly [number, number, number] = [0, 1, 0];

export const FLAT_TERRAIN: TerrainField = {
  hasTerrain: false,
  maxOffset: 0,
  plateaus: [],
  offsetAt: () => 0,
  normalAt: () => UP,
  ringRange: () => ({ min: 0, max: 0, mean: 0 }),
};

// Monotone-clamped Catmull-Rom 1D cubic interpolation so DEM grid cells blend smoothly without creases or overshoot.
function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t, t3 = t2 * t;
  const raw = 0.5 * (
    (2 * p1)
    + (-p0 + p2) * t
    + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2
    + (-p0 + 3 * p1 - 3 * p2 + p3) * t3
  );
  const lo = Math.min(p1, p2), hi = Math.max(p1, p2);
  return raw < lo ? lo : raw > hi ? hi : raw;
}

function pointInRing(x: number, z: number, ring: readonly Point2[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i]!, [xj, zj] = ring[j]!;
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

function distToRing(x: number, z: number, ring: readonly Point2[]): number {
  let minD2 = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[j]!, [bx, bz] = ring[i]!;
    const dx = bx - ax, dz = bz - az, len2 = dx * dx + dz * dz;
    const t = len2 > 1e-12 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len2)) : 0;
    const px = ax + dx * t - x, pz = az + dz * t - z;
    const d2 = px * px + pz * pz;
    if (d2 < minD2) minD2 = d2;
  }
  return Math.sqrt(minD2);
}

/** Signed distance to a closed polygon ring: <= 0 inside, > 0 outside. */
export function signedDistanceToRing(x: number, z: number, ring: readonly Point2[]): number {
  const d = distToRing(x, z, ring);
  return pointInRing(x, z, ring) ? -d : d;
}

/**
 * Creates a smooth terrain lookup over `bounds` [left, right, near, far] from encoded decimetres,
 * optionally shaped by data-declared flat-topped rock plateaus and cliffs.
 */
export function createTerrainField(
  bounds: MapBox,
  terrain: { cols: number; rows: number; heights: readonly number[] } | undefined,
  plateaus: readonly TerrainPlateauSpec[] = [],
): TerrainField {
  if (!terrain || terrain.cols < 2 || terrain.rows < 2 || terrain.heights.length < terrain.cols * terrain.rows) {
    return FLAT_TERRAIN;
  }
  const { cols, rows } = terrain;
  const values = decodeTerrain(terrain);
  let maxOffset = 0;
  for (let i = 0; i < values.length; i++) {
    if (values[i]! > maxOffset) maxOffset = values[i]!;
  }
  for (const p of plateaus) {
    if (p.elevation > maxOffset) maxOffset = p.elevation;
  }
  const [left, right, near, far] = bounds;
  const invW = right > left ? (cols - 1) / (right - left) : 0;
  const invD = far > near ? (rows - 1) / (far - near) : 0;
  const maxC = cols - 1, maxR = rows - 1;

  const sampleDem = (x: number, z: number): number => {
    const fx = Math.max(0, Math.min(maxC, (x - left) * invW));
    const fz = Math.max(0, Math.min(maxR, (z - near) * invD));
    const c1 = Math.min(maxC - 1, Math.floor(fx)), r1 = Math.min(maxR - 1, Math.floor(fz));
    const dc = fx - c1, dr = fz - r1;
    const c0 = c1 > 0 ? c1 - 1 : 0, c2 = c1 + 1, c3 = c1 + 2 > maxC ? maxC : c1 + 2;
    const o0 = (r1 > 0 ? r1 - 1 : 0) * cols, o1 = r1 * cols, o2 = (r1 + 1) * cols, o3 = (r1 + 2 > maxR ? maxR : r1 + 2) * cols;
    return catmullRom(
      catmullRom(values[o0 + c0]!, values[o0 + c1]!, values[o0 + c2]!, values[o0 + c3]!, dc),
      catmullRom(values[o1 + c0]!, values[o1 + c1]!, values[o1 + c2]!, values[o1 + c3]!, dc),
      catmullRom(values[o2 + c0]!, values[o2 + c1]!, values[o2 + c2]!, values[o2 + c3]!, dc),
      catmullRom(values[o3 + c0]!, values[o3 + c1]!, values[o3 + c2]!, values[o3 + c3]!, dc),
      dr,
    );
  };

  const offsetAt = (x: number, z: number): number => {
    let h = sampleDem(x, z);
    for (const p of plateaus) {
      const pad = p.cliffWidth;
      if (x < p.box[0] - pad || x > p.box[1] + pad || z < p.box[2] - pad || z > p.box[3] + pad) continue;
      const sd = signedDistanceToRing(x, z, p.ring);
      if (sd >= pad) continue;
      // The top is one height. A leftover of the DEM would seat a wide pad above the buildings on it.
      const target = p.elevation;
      if (sd <= 0) {
        h = target;
      } else {
        const u = 1 - sd / pad;
        const t = p.profile === "linear" ? u : u * u * (3 - 2 * u);
        h = h + (target - h) * t;
      }
    }
    return h;
  };

  const eps = 0.75;
  const normalAt = (x: number, z: number): readonly [number, number, number] => {
    const dhdx = (offsetAt(x + eps, z) - offsetAt(x - eps, z)) / (2 * eps);
    const dhdz = (offsetAt(x, z + eps) - offsetAt(x, z - eps)) / (2 * eps);
    const invLen = 1 / Math.hypot(-dhdx, 1, -dhdz);
    return [-dhdx * invLen, invLen, -dhdz * invLen];
  };

  const ringRange = (ring: readonly Point2[]): { min: number; max: number; mean: number } => {
    if (!ring.length) return { min: 0, max: 0, mean: 0 };
    let min = Infinity, max = -Infinity, sum = 0;
    for (const [x, z] of ring) {
      const h = offsetAt(x, z);
      if (h < min) min = h;
      if (h > max) max = h;
      sum += h;
    }
    return { min, max, mean: sum / ring.length };
  };

  return { hasTerrain: true, maxOffset, plateaus, offsetAt, normalAt, ringRange };
}

/**
 * Computes the min and max terrain offset across a building's footprint by sampling all ring vertices,
 * subdivided perimeter edges (at most `step` units apart), centroid, and interior grid points.
 */
export function footprintTerrainRange(
  rings: readonly (readonly Point2[])[],
  offsetAt: (x: number, z: number) => number,
  step = 5,
): { min: number; max: number } {
  const outer = rings[0];
  if (!outer || outer.length === 0) return { min: 0, max: 0 };
  let min = Infinity, max = -Infinity;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, cx = 0, cz = 0;
  const sample = (x: number, z: number): void => {
    const h = offsetAt(x, z);
    if (h < min) min = h;
    if (h > max) max = h;
  };
  for (let i = 0; i < outer.length; i++) {
    const a = outer[i]!, b = outer[(i + 1) % outer.length]!;
    sample(a[0], a[1]);
    cx += a[0]; cz += a[1];
    if (a[0] < minX) minX = a[0]; if (a[0] > maxX) maxX = a[0];
    if (a[1] < minZ) minZ = a[1]; if (a[1] > maxZ) maxZ = a[1];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len > step) {
      const segs = Math.ceil(len / step);
      for (let s = 1; s < segs; s++) {
        const t = s / segs;
        sample(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t);
      }
    }
  }
  sample(cx / outer.length, cz / outer.length);
  for (let ri = 1; ri < rings.length; ri++) {
    for (const [x, z] of rings[ri]!) sample(x, z);
  }
  const spanX = maxX - minX, spanZ = maxZ - minZ;
  if (spanX > step && spanZ > step) {
    const nx = Math.min(24, Math.ceil(spanX / step));
    const nz = Math.min(24, Math.ceil(spanZ / step));
    const dx = spanX / nx, dz = spanZ / nz;
    for (let ix = 1; ix < nx; ix++) {
      const x = minX + ix * dx;
      for (let iz = 1; iz < nz; iz++) {
        const z = minZ + iz * dz;
        if (pointInRing(x, z, outer)) sample(x, z);
      }
    }
  }
  return min <= max ? { min, max } : { min: 0, max: 0 };
}

/** Minimum terrain base offset (above GROUND_Y) that seats an entire building footprint above the terrain mesh. */
export function seatOffsetForFootprint(
  rings: readonly (readonly Point2[])[],
  offsetAt: (x: number, z: number) => number,
  clearance = 0.06,
): number {
  const { max } = footprintTerrainRange(rings, offsetAt);
  return max + clearance;
}

/** Subdivides a 2D polyline so no segment exceeds `maxStep` scene units, allowing ways to hug sloped terrain. */
export function subdivideLine(points: readonly Point2[], maxStep: number): Point2[] {
  if (points.length < 2) return [...points];
  const out: Point2[] = [points[0]!];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!, b = points[i]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const steps = Math.max(1, Math.ceil(len / maxStep));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

// How far a street's straight piece may part from the hill under it before it is cut shorter.
const STREET_FIT = 0.06;

/** Whether the ground bends away from the straight piece between two points. */
export function partsFromGround(a: Point2, b: Point2, offset: (x: number, z: number) => number, fit = STREET_FIT): boolean {
  const from = offset(a[0], a[1]), to = offset(b[0], b[1]);
  return [0.25, 0.5, 0.75].some((t) =>
    Math.abs(offset(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t) - from - (to - from) * t) > fit);
}

/** A street's line cut to follow the hill: in pieces of 6 units and, where the city sets a street step, each piece the
 *  ground bends away from halved until it fits or is that short. */
export function streetLine(points: readonly Point2[], offset: (x: number, z: number) => number, step?: number): Point2[] {
  const line = subdivideLine(points, 6);
  if (!step) return line;
  const out: Point2[] = line.slice(0, 1);
  const fit = (a: Point2, b: Point2): void => {
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) > step && partsFromGround(a, b, offset)) {
      const mid: Point2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      fit(a, mid);
      fit(mid, b);
    } else out.push(b);
  };
  for (let i = 1; i < line.length; i++) fit(line[i - 1]!, line[i]!);
  return out;
}

/** Recursively splits a 2D triangle until all edges are <= `maxStep` (or flat enough when `fit` is given). */
export function subdivideTriangle(
  a: Point2,
  b: Point2,
  c: Point2,
  maxStep: number,
  out: [Point2, Point2, Point2][],
  depth = 0,
  fit?: (p: Point2, q: Point2) => boolean,
): void {
  const ab = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const bc = Math.hypot(c[0] - b[0], c[1] - b[1]);
  const ca = Math.hypot(a[0] - c[0], a[1] - c[1]);
  const longest = Math.max(ab, bc, ca);
  const curved = !!fit && depth < 10 && longest > 0.75 && (fit(a, b) || fit(b, c) || fit(c, a));
  if ((depth >= 4 || longest <= maxStep) && !curved) {
    out.push([a, b, c]);
    return;
  }
  if (ab >= bc && ab >= ca) {
    const m: Point2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    subdivideTriangle(a, m, c, maxStep, out, depth + 1, fit);
    subdivideTriangle(m, b, c, maxStep, out, depth + 1, fit);
  } else if (bc >= ca) {
    const m: Point2 = [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2];
    subdivideTriangle(a, b, m, maxStep, out, depth + 1, fit);
    subdivideTriangle(a, m, c, maxStep, out, depth + 1, fit);
  } else {
    const m: Point2 = [(c[0] + a[0]) / 2, (c[1] + a[1]) / 2];
    subdivideTriangle(a, b, m, maxStep, out, depth + 1, fit);
    subdivideTriangle(m, b, c, maxStep, out, depth + 1, fit);
  }
}

/** Smoothly arches a bridge deck between the ground offsets at its two ends (with gentle arch crown). */
export function bridgeOffset(
  a: Point2,
  b: Point2,
  t: number,
  groundOffset: (x: number, z: number) => number,
  archCrown = 0.55,
): number {
  const ha = groundOffset(a[0], a[1]), hb = groundOffset(b[0], b[1]);
  const linear = ha + (hb - ha) * t;
  const crown = archCrown * 4 * t * (1 - t);
  return Math.max(groundOffset(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t), linear + crown);
}
