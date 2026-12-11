// A real roof (city-map-roof-model.ts) over a footprint as faces: each footprint triangle cut where the planes of a
// piece take over from one another and to the piece's region, lifted onto its plane, and the upright sides where a
// piece stands above the roof beside it (a dormer's cheeks, a raised wing's wall, a penthouse's walls). The walls
// along the footprint are the caller's, up to `roofBreaks` and `runHeights`. Plain geometry over footprint points.
import { earClip, keyhole } from "../../../shared/layout/index.ts";
import { pieceAt, planeAt, roofBreaks, roofHeight, type RoofModel, type RoofPiece, type RoofPlane } from "./city-map-roof-model.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

export interface RoofFaces {
  /** A roof triangle on `plane`, wound as the footprint's triangles are. */
  slope(a: Point3, b: Point3, c: Point3, plane: RoofPlane): void;
  /** An upright side from p to r, from `lo` up to `hi` at each end. */
  side(p: Point2, r: Point2, lo: readonly [number, number], hi: readonly [number, number]): void;
}

// A flat plane at the roof's base.
const flat = (h: number): RoofPlane => ({ h, x: 0, z: 0, gx: 0, gz: 0 });
// Under this (units) one piece is not hidden by another.
const HIDDEN = 0.02;

/** How much light a roof plane catches: flat roofs full, slopes by which way they face. */
export function planeLight(p: RoofPlane): number {
  const n = Math.hypot(p.gx, 1, p.gz), nx = -p.gx / n, ny = 1 / n, nz = -p.gz / n;
  return Math.min(1.04, 0.74 + 0.26 * ny + 0.1 * nx + 0.08 * nz);
}

// The part of a convex polygon where a x + b z + c >= 0.
function keep(points: readonly Point2[], a: number, b: number, c: number): Point2[] {
  const out: Point2[] = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i]!, q = points[(i + 1) % points.length]!, sp = a * p[0] + b * p[1] + c, sq = a * q[0] + b * q[1] + c;
    if (sp >= 0) out.push(p);
    if ((sp >= 0) !== (sq >= 0)) {
      const t = sp / (sp - sq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  return out;
}

const area = (points: readonly Point2[]): number => {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i]!, q = points[(i + 1) % points.length]!;
    sum += p[0] * q[1] - q[0] * p[1];
  }
  return sum / 2;
};

// A convex polygon cut to a convex region counter-clockwise in x/z (the inside left of each edge).
function toRegion(points: readonly Point2[], region: readonly Point2[]): Point2[] {
  let out: Point2[] = [...points];
  for (let i = 0; i < region.length && out.length >= 3; i++) {
    const a = region[i]!, b = region[(i + 1) % region.length]!, ex = b[0] - a[0], ez = b[1] - a[1];
    out = keep(out, -ez, ex, ez * a[0] - ex * a[1]);
  }
  return out;
}

// The roof of every piece but `skip` over (x, z).
function besides(model: RoofModel, skip: RoofPiece, x: number, z: number): number {
  let h = model.base > 0 ? model.base : -Infinity;
  for (const piece of model.pieces) if (piece !== skip) h = Math.max(h, pieceAt(piece, x, z));
  return h;
}

/** The roof's faces over `rings` (outer first, then courtyards), `y` units above the heights the model gives. */
export function drawRoofModel(model: RoofModel, rings: readonly (readonly Point2[])[], y: number, faces: RoofFaces): void {
  const triangles = earClip(keyhole(rings));
  const emit = (polygon: readonly Point2[], plane: RoofPlane, piece: RoofPiece | undefined): void => {
    if (polygon.length < 3 || Math.abs(area(polygon)) < 1e-4) return;
    // A piece wholly under another there is hidden: leave it out.
    const lift = polygon.map((p) => planeAt(plane, p[0], p[1]));
    if (polygon.every((p, i) => lift[i]! < (piece ? besides(model, piece, p[0], p[1]) : roofHeight(model, p[0], p[1])) - HIDDEN)) return;
    const at = (i: number): Point3 => [polygon[i]![0], y + lift[i]!, polygon[i]![1]];
    for (let i = 1; i + 1 < polygon.length; i++) faces.slope(at(0), at(i), at(i + 1), plane);
  };
  for (const triangle of triangles) {
    if (model.base > 0) emit(triangle, flat(model.base), undefined);
    for (const piece of model.pieces) {
      const cut = piece.region ? toRegion(triangle, piece.region) : triangle;
      if (cut.length < 3) continue;
      piece.planes.forEach((plane, i) => {
        // Where this plane is the lowest of its piece (ties go to the first).
        let cell: Point2[] = cut;
        piece.planes.forEach((other, j) => {
          if (j === i || cell.length < 3) return;
          // other - plane >= 0, written as a x + b z + c.
          const a = other.gx - plane.gx, b = other.gz - plane.gz;
          const c = (other.h - other.gx * other.x - other.gz * other.z) - (plane.h - plane.gx * plane.x - plane.gz * plane.z);
          cell = keep(cell, a, b, j < i ? c - 1e-6 : c);
        });
        emit(cell, plane, piece);
      });
    }
  }
  for (const piece of model.pieces) if (piece.region) sides(model, piece, piece.region, rings, y, faces);
}

// The upright sides along a piece's region edges inside the footprint, where it stands above the roof beside it.
function sides(model: RoofModel, piece: RoofPiece, region: readonly Point2[], rings: readonly (readonly Point2[])[], y: number,
  faces: RoofFaces): void {
  region.forEach((a, i) => {
    const b = region[(i + 1) % region.length]!, ex = b[0] - a[0], ez = b[1] - a[1], length = Math.hypot(ex, ez);
    if (length < 1e-3) return;
    // Outward is to the right of a counter-clockwise edge.
    const ox = ez / length * 2e-3, oz = -ex / length * 2e-3;
    for (const [p, r] of withinFootprint(a, b, rings)) {
      const points = roofBreaks(model, p, r);
      for (let k = 0; k + 1 < points.length; k++) {
        const s = points[k]!, t = points[k + 1]!;
        const inner = (q: Point2, to: Point2): number => pieceAt(piece, q[0] - ox + (to[0] - q[0]) * 1e-4, q[1] - oz + (to[1] - q[1]) * 1e-4);
        const outer = (q: Point2, to: Point2): number => besides(model, piece, q[0] + ox + (to[0] - q[0]) * 1e-4, q[1] + oz + (to[1] - q[1]) * 1e-4);
        const hi = [inner(s, t), inner(t, s)] as const, lo = [outer(s, t), outer(t, s)] as const;
        if (!(hi[0] > lo[0] + HIDDEN || hi[1] > lo[1] + HIDDEN)) continue;
        const floor = (h: number, top: number): number => Math.min(Number.isFinite(h) ? h : top, top);
        faces.side(s, t, [y + floor(lo[0], hi[0]), y + floor(lo[1], hi[1])], [y + hi[0], y + hi[1]]);
      }
    }
  });
}

// The stretches of the segment from a to b that lie inside the footprint.
function withinFootprint(a: Point2, b: Point2, rings: readonly (readonly Point2[])[]): [Point2, Point2][] {
  const dx = b[0] - a[0], dz = b[1] - a[1], cuts = [0, 1];
  for (const ring of rings) ring.forEach((r, i) => {
    const s = ring[(i + 1) % ring.length]!, ex = s[0] - r[0], ez = s[1] - r[1], det = dx * ez - dz * ex;
    if (Math.abs(det) < 1e-12) return;
    const t = ((r[0] - a[0]) * ez - (r[1] - a[1]) * ex) / det, u = ((r[0] - a[0]) * dz - (r[1] - a[1]) * dx) / det;
    if (t > 0 && t < 1 && u >= 0 && u <= 1) cuts.push(t);
  });
  cuts.sort((p, q) => p - q);
  const at = (t: number): Point2 => [a[0] + dx * t, a[1] + dz * t], out: [Point2, Point2][] = [];
  for (let k = 0; k + 1 < cuts.length; k++) {
    if (cuts[k + 1]! - cuts[k]! < 1e-4) continue;
    const mid = at((cuts[k]! + cuts[k + 1]!) / 2);
    if (insideRings(rings, mid)) out.push([at(cuts[k]!), at(cuts[k + 1]!)]);
  }
  return out;
}

function insideRings(rings: readonly (readonly Point2[])[], [x, z]: Point2): boolean {
  let hit = false;
  for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i]!, [xj, zj] = ring[j]!;
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}
