// The outline a building mapped in parts stands on: the union of its parts, outer ring first, then its courtyards.
// A landmark drawn from its parts keeps its floors and its cut on this outline, not on the one mapped round it, which
// takes in buttresses, steps and lean-to sheds its walls do not follow. Plain 2D geometry in world units.
import { inFootprint, ringArea } from "../../../shared/layout/index.ts";
import type { Point2 } from "./street-path-types.ts";

/** The widest crack between two parts of a building the floors close over. Its walls stand on one side of it only
 *  (amsterdam-landmark-mass.ts), so the floor runs across it to them. World units. */
export const CRACK = .3;
// How close a corner of one part comes to another part's wall to stand on it (mapped parts meet a few centimetres
// apart), and how close two points are to be one.
const SNAP = .15, SAME = 1e-7, JOIN = 1e-5;

type Ring = Point2[];
type Segment = [Point2, Point2];

const gap = (p: Point2, q: Point2): number => Math.hypot(p[0] - q[0], p[1] - q[1]);
// The nearest point to p on the segment a-b.
function onSegment(p: Point2, a: Point2, b: Point2): Point2 {
  const dx = b[0] - a[0], dz = b[1] - a[1], length2 = dx * dx + dz * dz;
  const t = length2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / length2)) : 0;
  return [a[0] + dx * t, a[1] + dz * t];
}

// The parts, largest first, each fitted to those before it: a corner within SNAP of an earlier part's corner or wall
// moves onto it, and an earlier part's corner within SNAP of its wall joins that wall, so parts mapped a few
// centimetres apart share their walls exactly.
function snapped(parts: readonly (readonly (readonly Point2[])[])[]): Ring[][] {
  const out: Ring[][] = [];
  for (const rings of [...parts].sort((p, q) => ringArea(q[0] ?? []) - ringArea(p[0] ?? []))) {
    const fixed = out.flatMap((done) => done), corners = fixed.flat();
    out.push(rings.map((ring) => ring.flatMap((p, k): Point2[] => {
      let to: Point2 = [p[0], p[1]], near = SNAP;
      for (const c of corners) if (gap(p, c) < near) [to, near] = [c, gap(p, c)];
      if (near === SNAP) for (const other of fixed) other.forEach((c, m) => {
        const foot = onSegment(p, c, other[(m + 1) % other.length]!);
        if (gap(p, foot) < near) [to, near] = [foot, gap(p, foot)];
      });
      // The earlier corners along the wall from here to the next corner, in order.
      const next = ring[(k + 1) % ring.length]!, along = (c: Point2): number => gap(c, p);
      const joins = corners.filter((c) => gap(c, p) > SNAP && gap(c, next) > SNAP && gap(c, onSegment(c, p, next)) < SNAP).sort((c, d) => along(c) - along(d));
      return [to, ...joins.map((c): Point2 => [c[0], c[1]])];
    })));
  }
  return out;
}

// The cracks between the parts, each as a thin piece filling it: wherever a wall of one part runs along a wall of
// another, facing it less than a crack away, the strip between them.
function fillers(parts: readonly Ring[][]): Ring[] {
  const walls = parts.map((rings) => rings.flatMap((ring) => ring.flatMap((a, k) => {
    const b = ring[(k + 1) % ring.length]!, length = gap(a, b);
    if (length < SAME) return [];
    const u: Point2 = [(b[0] - a[0]) / length, (b[1] - a[1]) / length], mid: Point2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const sign = inFootprint([mid[0] + u[1] * JOIN, mid[1] - u[0] * JOIN], rings) ? -1 : 1;
    return [{ a, b, length, u, n: [u[1] * sign, -u[0] * sign] as Point2 }];
  })));
  const out: Ring[] = [];
  walls.forEach((own, i) => walls.slice(i + 1).forEach((theirs) => {
    for (const e of own) for (const f of theirs) {
      if (Math.abs(e.u[0] * f.u[1] - e.u[1] * f.u[0]) > .35 || e.n[0] * f.n[0] + e.n[1] * f.n[1] > 0) continue;
      // f in e's frame: along e from its start, and out from it.
      const along = (p: Point2): number => (p[0] - e.a[0]) * e.u[0] + (p[1] - e.a[1]) * e.u[1];
      const off = (p: Point2): number => (p[0] - e.a[0]) * e.n[0] + (p[1] - e.a[1]) * e.n[1];
      const [ta, tb] = [along(f.a), along(f.b)], [oa, ob] = [off(f.a), off(f.b)];
      if (Math.abs(tb - ta) < SAME) continue;
      const offAt = (t: number): number => oa + (ob - oa) * (t - ta) / (tb - ta);
      let t0 = Math.max(0, Math.min(ta, tb)), t1 = Math.min(e.length, Math.max(ta, tb));
      // Only the stretch of f outside e's part and less than a crack from it.
      for (const level of [0, CRACK]) {
        const at = ta + (tb - ta) * (level - oa) / (ob - oa), keep = (t: number): boolean => level ? offAt(t) <= level : offAt(t) >= level;
        if (ob !== oa && at > t0 && at < t1) [t0, t1] = keep(t0) ? [t0, at] : [at, t1];
      }
      if (t1 - t0 < JOIN || offAt((t0 + t1) / 2) < 0 || offAt((t0 + t1) / 2) > CRACK || Math.max(offAt(t0), offAt(t1)) < JOIN) continue;
      const on = (t: number, o: number): Point2 => [e.a[0] + e.u[0] * t + e.n[0] * o, e.a[1] + e.u[1] * t + e.n[1] * o];
      out.push([on(t0, 0), on(t1, 0), on(t1, offAt(t1)), on(t0, offAt(t0))]);
    }
  }));
  return out;
}

// Where along a-b (0 to 1) another edge crosses it or ends on it.
function cutsOn(a: Point2, b: Point2, c: Point2, d: Point2): number[] {
  const rx = b[0] - a[0], rz = b[1] - a[1], sx = d[0] - c[0], sz = d[1] - c[1], length2 = rx * rx + rz * rz;
  const along = (p: Point2): number => ((p[0] - a[0]) * rx + (p[1] - a[1]) * rz) / length2;
  const cuts = [c, d].filter((p) => gap(p, onSegment(p, a, b)) < SAME).map(along), denom = rx * sz - rz * sx;
  if (Math.abs(denom) > 1e-12) {
    const t = ((c[0] - a[0]) * sz - (c[1] - a[1]) * sx) / denom, u = ((c[0] - a[0]) * rz - (c[1] - a[1]) * rx) / denom;
    if (u > 0 && u < 1) cuts.push(t);
  }
  return cuts.filter((t) => t > 0 && t < 1);
}

// The stretches of the parts' edges with no part just past them: the union's boundary, each part's inside on its left.
function boundary(parts: readonly Ring[][]): Segment[] {
  const edges = parts.flatMap((rings, i) => rings.flatMap((ring) => ring.map((p, k) => ({ a: p, b: ring[(k + 1) % ring.length]!, part: i }))));
  const kept: Segment[] = [];
  for (const { a, b, part } of edges) {
    const length = gap(a, b);
    if (length < SAME) continue;
    const ts = [0, 1, ...edges.flatMap((e) => cutsOn(a, b, e.a, e.b))].sort((p, q) => p - q);
    const nx = (b[1] - a[1]) / length, nz = -(b[0] - a[0]) / length, at = (t: number): Point2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    for (let k = 0; k + 1 < ts.length; k++) {
      if ((ts[k + 1]! - ts[k]!) * length < SAME) continue;
      const mid = at((ts[k]! + ts[k + 1]!) / 2), side = (d: number): Point2 => [mid[0] + nx * d, mid[1] + nz * d];
      const leftIn = inFootprint(side(-JOIN), parts[part]!);
      if (parts.some((rings) => inFootprint(side(leftIn ? JOIN : -JOIN), rings))) continue;
      kept.push(leftIn ? [at(ts[k]!), at(ts[k + 1]!)] : [at(ts[k + 1]!), at(ts[k]!)]);
    }
  }
  // Parts overlapping along a wall give its stretch twice.
  return kept.filter(([a, b], i) => !kept.some(([c, d], j) => j < i && gap(a, c) < JOIN && gap(b, d) < JOIN));
}

// The boundary's stretches joined end to end into rings, or nothing when they do not close.
function chain(segments: readonly Segment[]): Ring[] | undefined {
  const left = [...segments], rings: Ring[] = [];
  while (left.length) {
    const first = left.pop()!, ring: Ring = [first[0]];
    for (let end = first[1]; gap(end, ring[0]!) > JOIN;) {
      let next = -1, best = JOIN;
      left.forEach(([a], i) => { if (gap(a, end) < best) [next, best] = [i, gap(a, end)]; });
      if (next < 0) return undefined;
      ring.push(end);
      end = left.splice(next, 1)[0]![1];
    }
    rings.push(ring);
  }
  return rings;
}

const signedArea = (ring: readonly Point2[]): number =>
  ring.reduce((sum, p, i) => { const q = ring[(i + 1) % ring.length]!; return sum + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
const perimeter = (ring: readonly Point2[]): number => ring.reduce((sum, p, i) => sum + gap(p, ring[(i + 1) % ring.length]!), 0);
// Whether a ring is no wider, on average, than a crack: a sliver of one closed between two parts.
const thin = (ring: readonly Point2[]): boolean => 2 * Math.abs(signedArea(ring)) < CRACK * perimeter(ring);

// Drops the corners a ring runs straight through.
const straightened = (ring: Ring): Ring => ring.filter((p, i) => {
  const a = ring[(i + ring.length - 1) % ring.length]!, b = ring[(i + 1) % ring.length]!;
  return Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) / (gap(a, b) || 1) > 1e-6;
});

const withFillers = (parts: Ring[][]): Ring[][] => [...parts, ...fillers(parts).map((ring) => [ring])];

/** The union of some parts (each its outer ring, then its courtyards) with the cracks between them closed: its outer
 *  ring and courtyards, or nothing when they do not join into one outline. */
export function partsOutline(parts: readonly (readonly (readonly Point2[])[])[]): Point2[][] | undefined {
  const rings = chain(boundary(withFillers(snapped(parts))))?.filter((ring) => ring.length >= 3 && !thin(ring)).sort((p, q) => Math.abs(signedArea(q)) - Math.abs(signedArea(p)));
  const [outer, ...rest] = rings ?? [];
  // Every other ring turns the other way round, a courtyard; one turning the same way is a part standing apart.
  if (!outer || rest.some((ring) => Math.sign(signedArea(ring)) === Math.sign(signedArea(outer)))) return undefined;
  return [outer, ...rest].map(straightened);
}
