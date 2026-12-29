// The ridges and hips of a real roof (city-map-roof-model.ts): where two planes of one piece meet as its top. A piece's
// roof is the lowest of its planes, so wherever two of them are both lowest they meet in a crease that rises to both
// sides, never a valley. Each runs where both planes are the piece's lowest, within its region and the footprint, and
// shows where no other piece stands over it. Plain geometry over footprint points.
import { inRegion, planeAt, roofHeight, type RoofModel, type RoofPlane } from "./city-map-roof-model.ts";
import type { Point2 } from "./street-path-types.ts";

/** A ridge from a to b (x, z) between two planes. */
export interface RoofRidge { a: Point2; b: Point2; planes: readonly [RoofPlane, RoofPlane] }

// Shorter than this (units) a crease is a corner, not a ridge.
const SHORTEST = 0.1;
// How far (units) a ridge may sit under the roof there and still show.
const SHOWS = 1e-3;

// The constant of a plane written as h = gx x + gz z + c.
const offset = (p: RoofPlane): number => p.h - p.gx * p.x - p.gz * p.z;

/** The ridges of `model` over the footprint `rings`, piece by piece. */
export function* roofRidges(model: RoofModel, rings: readonly (readonly Point2[])[]): Generator<RoofRidge[], void, void> {
  const outer = rings[0] ?? [];
  if (outer.length < 3) return;
  const xs = outer.map((p) => p[0]), zs = outer.map((p) => p[1]);
  const box = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)] as const;
  for (const piece of model.pieces) {
    const { planes } = piece, out: RoofRidge[] = [];
    for (let i = 0; i < planes.length; i++) for (let j = i + 1; j < planes.length; j++) {
      const p = planes[i]!, q = planes[j]!, a = p.gx - q.gx, b = p.gz - q.gz, n = a * a + b * b;
      if (n < 1e-6) continue;
      // Where p = q: a x + b z = c, through `at` along `dir`.
      const c = offset(q) - offset(p), at: Point2 = [a * c / n, b * c / n], dir: Point2 = [-b, a];
      let lo = -Infinity, hi = Infinity;
      // Keep where s + k t >= 0.
      const keep = (s: number, k: number): void => {
        if (Math.abs(k) < 1e-12) { if (s < 0) [lo, hi] = [1, 0]; return; }
        const t = -s / k;
        if (k > 0) lo = Math.max(lo, t); else hi = Math.min(hi, t);
      };
      // Within the footprint's box.
      keep(at[0] - box[0], dir[0]); keep(box[1] - at[0], -dir[0]); keep(at[1] - box[2], dir[1]); keep(box[3] - at[1], -dir[1]);
      // Where every other plane of the piece stands over p.
      planes.forEach((r, k) => {
        if (k === i || k === j) return;
        keep(planeAt(r, at[0], at[1]) - planeAt(p, at[0], at[1]), (r.gx - p.gx) * dir[0] + (r.gz - p.gz) * dir[1]);
      });
      // Inside the piece's region (counter-clockwise: the inside left of each edge).
      piece.region?.forEach((r, k) => {
        const s = piece.region![(k + 1) % piece.region!.length]!, ex = s[0] - r[0], ez = s[1] - r[1];
        keep(ex * (at[1] - r[1]) - ez * (at[0] - r[0]), ex * dir[1] - ez * dir[0]);
      });
      if (!(hi > lo)) continue;
      const point = (t: number): Point2 => [at[0] + dir[0] * t, at[1] + dir[1] * t];
      for (const [s, e] of inside(point(lo), point(hi), rings)) {
        const mid: Point2 = [(s[0] + e[0]) / 2, (s[1] + e[1]) / 2];
        if (Math.hypot(e[0] - s[0], e[1] - s[1]) < SHORTEST || (piece.region && !inRegion(piece.region, mid[0], mid[1]))) continue;
        if (roofHeight(model, mid[0], mid[1]) > planeAt(p, mid[0], mid[1]) + SHOWS) continue;
        out.push({ a: s, b: e, planes: [p, q] });
      }
    }
    yield out;
  }
}

// The stretches of the segment from a to b inside the footprint.
function inside(a: Point2, b: Point2, rings: readonly (readonly Point2[])[]): [Point2, Point2][] {
  const dx = b[0] - a[0], dz = b[1] - a[1], cuts = [0, 1];
  for (const ring of rings) ring.forEach((r, i) => {
    const s = ring[(i + 1) % ring.length]!, ex = s[0] - r[0], ez = s[1] - r[1], det = dx * ez - dz * ex;
    if (Math.abs(det) < 1e-12) return;
    const t = ((r[0] - a[0]) * ez - (r[1] - a[1]) * ex) / det, u = ((r[0] - a[0]) * dz - (r[1] - a[1]) * dx) / det;
    if (t > 0 && t < 1 && u >= 0 && u <= 1) cuts.push(t);
  });
  cuts.sort((p, q) => p - q);
  const at = (t: number): Point2 => [a[0] + dx * t, a[1] + dz * t], out: [Point2, Point2][] = [];
  for (let k = 0; k + 1 < cuts.length; k++) if (inRings(rings, at((cuts[k]! + cuts[k + 1]!) / 2))) out.push([at(cuts[k]!), at(cuts[k + 1]!)]);
  return out;
}

function inRings(rings: readonly (readonly Point2[])[], [x, z]: Point2): boolean {
  let hit = false;
  for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i]!, [xj, zj] = ring[j]!;
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}
