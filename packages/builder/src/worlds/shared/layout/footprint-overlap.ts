// How much two footprints share, in square units: each ring cut into triangles, every pair of triangles over the
// ground both rings cover clipped against each other (Sutherland-Hodgman) and the pieces summed, courtyards taken
// back out.
import { earClip, ringArea, type Point2 } from "./footprint-geometry.ts";

type Triangle = readonly [Point2, Point2, Point2];
type Box = readonly [left: number, right: number, near: number, far: number];
interface Piece { triangle: Triangle; box: Box }

const boxOf = (points: readonly Point2[]): Box => {
  let l = Infinity, r = -Infinity, n = Infinity, f = -Infinity;
  for (const [x, z] of points) [l, r, n, f] = [Math.min(l, x), Math.max(r, x), Math.min(n, z), Math.max(f, z)];
  return [l, r, n, f];
};
const turn = (a: Point2, b: Point2, p: Point2): number => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
const meet = (a: Box, b: Box): boolean => a[0] < b[1] && b[0] < a[1] && a[2] < b[3] && b[2] < a[3];

// Each ring's box and its triangles (counter-clockwise), worked out once per ring.
const cut = new WeakMap<readonly Point2[], { box: Box; pieces: readonly Piece[] }>();
function piecesOf(ring: readonly Point2[]): { box: Box; pieces: readonly Piece[] } {
  let known = cut.get(ring);
  if (!known) cut.set(ring, (known = { box: boxOf(ring), pieces: earClip(ring).map((t): Piece => {
    const triangle: Triangle = turn(t[0], t[1], t[2]) >= 0 ? t : [t[0], t[2], t[1]];
    return { triangle, box: boxOf(triangle) };
  }) }));
  return known;
}

/** The part of a polygon on the left of the line a-b (one polygon when it crosses the line at most twice). */
export function keepLeft(polygon: readonly Point2[], a: Point2, b: Point2): Point2[] {
  const out: Point2[] = [];
  for (let i = 0; i < polygon.length; i++) {
    const p = polygon[i]!, q = polygon[(i + 1) % polygon.length]!, sp = turn(a, b, p), sq = turn(a, b, q);
    if (sp >= 0) out.push(p);
    if ((sp >= 0) !== (sq >= 0)) {
      const t = sp / (sp - sq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  return out;
}

// Whether an edge of either triangle has the other wholly on or outside its line, so they share no ground.
function apart(a: Triangle, b: Triangle): boolean {
  for (const [one, two] of [[a, b], [b, a]] as const)
    for (let i = 0; i < 3; i++) {
      const from = one[i]!, to = one[(i + 1) % 3]!;
      if (turn(from, to, two[0]) <= 0 && turn(from, to, two[1]) <= 0 && turn(from, to, two[2]) <= 0) return true;
    }
  return false;
}

function triangleOverlap(a: Triangle, b: Triangle): number {
  if (apart(a, b)) return 0;
  const [p, q, r] = b;
  let shared: Point2[] = [...a];
  for (const [from, to] of [[p, q], [q, r], [r, p]] as const) {
    shared = keepLeft(shared, from, to);
    if (shared.length < 3) return 0;
  }
  return ringArea(shared);
}

/** The area two rings share. */
export function ringOverlap(a: readonly Point2[], b: readonly Point2[]): number {
  const one = piecesOf(a), two = piecesOf(b);
  if (!meet(one.box, two.box)) return 0;
  // Only triangles over the ground both boxes cover can share any.
  const both: Box = [Math.max(one.box[0], two.box[0]), Math.min(one.box[1], two.box[1]), Math.max(one.box[2], two.box[2]),
    Math.min(one.box[3], two.box[3])];
  const near = two.pieces.filter((t) => meet(t.box, both));
  let sum = 0;
  for (const s of one.pieces) if (meet(s.box, both)) for (const t of near) if (meet(s.box, t.box)) sum += triangleOverlap(s.triangle, t.triangle);
  return sum;
}

/** The area two footprints (an outer ring, then its courtyards) share. */
export function footprintOverlap(a: readonly (readonly Point2[])[], b: readonly (readonly Point2[])[]): number {
  let sum = 0;
  a.forEach((ra, i) => b.forEach((rb, j) => { sum += ((i === 0) === (j === 0) ? 1 : -1) * ringOverlap(ra, rb); }));
  return Math.max(0, sum);
}
