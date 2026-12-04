// Plane helpers for the real-map world, in the x/z ground plane.
import type { Point2 } from "./street-path-types.ts";

export interface Projection { at: Point2; t: number; distance: number; segment: number }

/** The point of segment a-b nearest p, with its fraction along the segment. */
export function projectOnSegment(p: Point2, a: Point2, b: Point2): { at: Point2; t: number; distance: number } {
  const dx = b[0] - a[0], dz = b[1] - a[1], square = dx * dx + dz * dz;
  const t = square ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / square)) : 0;
  const at: Point2 = [a[0] + dx * t, a[1] + dz * t];
  return { at, t, distance: Math.hypot(p[0] - at[0], p[1] - at[1]) };
}

/** The point of a polyline nearest p: which segment, its fraction and the distance. */
export function projectOnLine(p: Point2, line: readonly Point2[]): Projection {
  let best: Projection = { at: line[0] ?? p, t: 0, distance: Infinity, segment: 0 };
  for (let i = 0; i + 1 < line.length; i++) {
    const hit = projectOnSegment(p, line[i]!, line[i + 1]!);
    if (hit.distance < best.distance) best = { ...hit, segment: i };
  }
  return best;
}

/** The point of a closed ring's boundary nearest p, and the outward normal of that edge (rings counter-clockwise). */
export function nearestOnRing(p: Point2, ring: readonly Point2[]): { at: Point2; normal: Point2; distance: number } {
  let best = { at: ring[0] ?? p, normal: [0, 1] as Point2, distance: Infinity };
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
    const hit = projectOnSegment(p, a, b);
    if (hit.distance >= best.distance) continue;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    best = { at: hit.at, normal: [(b[1] - a[1]) / length, -(b[0] - a[0]) / length], distance: hit.distance };
  }
  return best;
}

export function pointInRing(p: Point2, ring: readonly Point2[]): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!, b = ring[j]!;
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) hit = !hit;
  }
  return hit;
}

export const ringArea = (ring: readonly Point2[]): number =>
  Math.abs(ring.reduce((sum, p, i) => { const q = ring[(i + 1) % ring.length]!; return sum + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);

export function ringCentre(ring: readonly Point2[]): Point2 {
  let x = 0, z = 0;
  for (const p of ring) {
    x += p[0];
    z += p[1];
  }
  return [x / Math.max(1, ring.length), z / Math.max(1, ring.length)];
}

/** The convex hull, counter-clockwise in x/z. */
export function hull(points: readonly Point2[]): Point2[] {
  const cross = (o: Point2, a: Point2, b: Point2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: Point2[]): Point2[] => {
    const out: Point2[] = [];
    for (const p of list) {
      while (out.length >= 2 && cross(out[out.length - 2]!, out[out.length - 1]!, p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return sorted.length < 3 ? sorted : [...half(sorted), ...half([...sorted].reverse())];
}

/** An axis-aligned box centred on `centre` that fits inside the ring: the shell a cutaway lifts. */
export function innerBox(ring: readonly Point2[], centre: Point2): [width: number, depth: number] {
  let [l, r, n, f] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const [x, z] of ring) {
    l = Math.min(l, x);
    r = Math.max(r, x);
    n = Math.min(n, z);
    f = Math.max(f, z);
  }
  const fullW = Math.min(centre[0] - l, r - centre[0]) * 2, fullD = Math.min(centre[1] - n, f - centre[1]) * 2;
  const fits = (w: number, d: number): boolean => [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]]
    .every(([sx, sz]) => pointInRing([centre[0] + sx! * w / 2, centre[1] + sz! * d / 2], ring));
  let lo = 0, hi = 1;
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) / 2;
    if (fits(fullW * mid, fullD * mid)) lo = mid;
    else hi = mid;
  }
  return [Math.max(.6, fullW * lo), Math.max(.6, fullD * lo)];
}

/** A point well inside the ring: the centre when it is inside, else the inside point nearest it on a scan. */
export function insidePoint(ring: readonly Point2[]): Point2 {
  const centre = ringCentre(ring);
  if (pointInRing(centre, ring)) return centre;
  let best = ring[0] ?? centre, score = Infinity;
  const [l, r, n, f] = ring.reduce(([a, b, c, d], [x, z]) => [Math.min(a, x), Math.max(b, x), Math.min(c, z), Math.max(d, z)],
    [Infinity, -Infinity, Infinity, -Infinity]);
  for (let i = 1; i < 12; i++) for (let j = 1; j < 12; j++) {
    const p: Point2 = [l + (r - l) * i / 12, n + (f - n) * j / 12];
    const d = Math.hypot(p[0] - centre[0], p[1] - centre[1]);
    if (d < score && pointInRing(p, ring)) {
      best = p;
      score = d;
    }
  }
  return best;
}
