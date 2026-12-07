// Optional bilinear DEM terrain heightfield for real-city maps (layout layer, no three.js).
// Flat cities omit `terrain` from map.json and use FLAT_TERRAIN (zero allocation, zero cost).
import { decodeTerrain } from "./city-map-format.ts";
import type { MapBox } from "./city-map-buildings.ts";
import type { Point2 } from "./street-path-types.ts";

export interface TerrainField {
  readonly hasTerrain: boolean;
  readonly maxOffset: number;
  offsetAt(x: number, z: number): number;
  ringRange(ring: readonly Point2[]): { min: number; max: number; mean: number };
}

export const FLAT_TERRAIN: TerrainField = {
  hasTerrain: false,
  maxOffset: 0,
  offsetAt: () => 0,
  ringRange: () => ({ min: 0, max: 0, mean: 0 }),
};

/** Creates a fast O(1) bilinear terrain lookup over `bounds` [left, right, near, far] from encoded decimetres. */
export function createTerrainField(
  bounds: MapBox,
  terrain: { cols: number; rows: number; heights: readonly number[] } | undefined,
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
  const [left, right, near, far] = bounds;
  const invW = right > left ? (cols - 1) / (right - left) : 0;
  const invD = far > near ? (rows - 1) / (far - near) : 0;
  const maxC = cols - 1, maxR = rows - 1;

  const offsetAt = (x: number, z: number): number => {
    const fx = Math.max(0, Math.min(maxC, (x - left) * invW));
    const fz = Math.max(0, Math.min(maxR, (z - near) * invD));
    const c0 = Math.min(maxC - 1, Math.floor(fx)), r0 = Math.min(maxR - 1, Math.floor(fz));
    const dc = fx - c0, dr = fz - r0;
    const row0 = r0 * cols + c0, row1 = row0 + cols;
    const h00 = values[row0]!, h10 = values[row0 + 1]!;
    const h01 = values[row1]!, h11 = values[row1 + 1]!;
    return (h00 * (1 - dc) + h10 * dc) * (1 - dr) + (h01 * (1 - dc) + h11 * dc) * dr;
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

  return { hasTerrain: true, maxOffset, offsetAt, ringRange };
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

/** Recursively splits a 2D triangle until all edges are <= `maxStep` (capped at depth 4), for terrain-hugging covers. */
export function subdivideTriangle(
  a: Point2,
  b: Point2,
  c: Point2,
  maxStep: number,
  out: [Point2, Point2, Point2][],
  depth = 0,
): void {
  const ab = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const bc = Math.hypot(c[0] - b[0], c[1] - b[1]);
  const ca = Math.hypot(a[0] - c[0], a[1] - c[1]);
  if (depth >= 4 || Math.max(ab, bc, ca) <= maxStep) {
    out.push([a, b, c]);
    return;
  }
  if (ab >= bc && ab >= ca) {
    const m: Point2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    subdivideTriangle(a, m, c, maxStep, out, depth + 1);
    subdivideTriangle(m, b, c, maxStep, out, depth + 1);
  } else if (bc >= ca) {
    const m: Point2 = [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2];
    subdivideTriangle(a, b, m, maxStep, out, depth + 1);
    subdivideTriangle(a, m, c, maxStep, out, depth + 1);
  } else {
    const m: Point2 = [(c[0] + a[0]) / 2, (c[1] + a[1]) / 2];
    subdivideTriangle(a, b, m, maxStep, out, depth + 1);
    subdivideTriangle(m, b, c, maxStep, out, depth + 1);
  }
}

/** Smoothly arches a bridge deck between the ground offsets at its two ends (with gentle Roman arch crown). */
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
