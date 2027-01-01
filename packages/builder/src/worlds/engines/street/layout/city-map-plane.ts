// Plane helpers for the real-map world, in the x/z ground plane.
import { pointInRing } from "../../../shared/layout/index.ts";
import type { MapBox } from "./city-map-buildings.ts";
import type { Point2 } from "./street-path-types.ts";

export { pointInRing, ringArea } from "../../../shared/layout/index.ts";

export function boxOf(points: readonly Point2[]): MapBox {
  let l = Infinity, r = -Infinity, n = Infinity, f = -Infinity;
  for (const [x, z] of points) {
    l = Math.min(l, x);
    r = Math.max(r, x);
    n = Math.min(n, z);
    f = Math.max(f, z);
  }
  return [l, r, n, f];
}

export interface Projection { at: Point2; t: number; distance: number; segment: number }

/** The point of segment a-b nearest p, with its fraction along the segment. */
export function projectOnSegment(p: Point2, a: Point2, b: Point2): { at: Point2; t: number; distance: number } {
  const dx = b[0] - a[0], dz = b[1] - a[1], square = dx * dx + dz * dz;
  const t = square ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / square)) : 0;
  const at: Point2 = [a[0] + dx * t, a[1] + dz * t];
  return { at, t, distance: Math.hypot(p[0] - at[0], p[1] - at[1]) };
}

/** Polylines bucketed by segment on a grid, for many nearest-point questions that only care within a reach. */
export function lineIndex(lines: readonly (readonly Point2[])[], cell = 24): {
  // projectOnLine on line `line` when that line passes within `reach` of p (the same projection), else undefined.
  near(p: Point2, reach: number, line?: number): (Projection & { line: number }) | undefined;
} {
  // Cells by a number (the map spans far fewer than 2^13 cells a side), segments as line and segment index.
  const cellKey = (i: number, j: number): number => (i + 4096) * 8192 + j + 4096;
  const cells = new Map<number, number[]>(), segments: [line: number, segment: number][] = [];
  lines.forEach((points, line) => {
    for (let s = 0; s + 1 < points.length; s++) {
      const a = points[s]!, b = points[s + 1]!, id = segments.push([line, s]) - 1;
      for (let i = Math.floor(Math.min(a[0], b[0]) / cell); i <= Math.floor(Math.max(a[0], b[0]) / cell); i++)
        for (let j = Math.floor(Math.min(a[1], b[1]) / cell); j <= Math.floor(Math.max(a[1], b[1]) / cell); j++) {
          const list = cells.get(cellKey(i, j));
          if (list) list.push(id);
          else cells.set(cellKey(i, j), [id]);
        }
    }
  });
  // The question each segment was last looked at for, so one crossing several cells is measured once.
  const seen = new Uint32Array(segments.length);
  let question = 0;
  return {
    near(p, reach, only) {
      // Every segment within reach crosses a cell of the square around p; as along the whole line, the nearest wins
      // and, of equally near ones, the first in segment order.
      question++;
      let best: { at: Point2; t: number; distance: number } | undefined, bestId = -1;
      for (let i = Math.floor((p[0] - reach) / cell); i <= Math.floor((p[0] + reach) / cell); i++)
        for (let j = Math.floor((p[1] - reach) / cell); j <= Math.floor((p[1] + reach) / cell); j++)
          for (const id of cells.get(cellKey(i, j)) ?? []) {
            if (seen[id] === question || (only !== undefined && segments[id]![0] !== only)) continue;
            seen[id] = question;
            const [line, segment] = segments[id]!, points = lines[line]!;
            const hit = projectOnSegment(p, points[segment]!, points[segment + 1]!);
            if (!best || hit.distance < best.distance || (hit.distance === best.distance && id < bestId)) [best, bestId] = [hit, id];
          }
      return best && best.distance <= reach ? { ...best, segment: segments[bestId]![1], line: segments[bestId]![0] } : undefined;
    },
  };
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

/** How far a point is from a closed ring's boundary: the distance nearestOnRing gives, as a number alone. The crowds ask
 *  this of every wall near every step, so it makes nothing. */
export function distanceToRing(x: number, z: number, ring: readonly Point2[]): number {
  let best = Infinity, least = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[i + 1 < ring.length ? i + 1 : 0]!, dx = b[0] - a[0], dz = b[1] - a[1], square = dx * dx + dz * dz;
    const t = square ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / square)) : 0;
    const ex = x - (a[0] + dx * t), ez = z - (a[1] + dz * t), far = ex * ex + ez * ez;
    // The exact root only for an edge that can be the nearest: each one costs an object.
    if (far > least * (1 + 1e-12)) continue;
    least = Math.min(least, far);
    best = Math.min(best, Math.hypot(ex, ez));
  }
  return best;
}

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
