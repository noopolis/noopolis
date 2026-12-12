// The plane geometry of night-window fronts: a street's centre-line segments and whether a footprint edge faces them.
import type { Point2 } from "./street-path-types.ts";

// How far a facade may stand from a street's centre line to front it, in units.
export const FRONT_REACH = 2.5;

export type Segment = readonly [Point2, Point2];

/** The closest point of a segment to p. */
export function closestOnSegment(p: Point2, [a, b]: Segment): Point2 {
  const dx = b[0] - a[0], dz = b[1] - a[1], length = dx * dx + dz * dz;
  const t = length > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / length)) : 0;
  return [a[0] + dx * t, a[1] + dz * t];
}

export const gap = (p: Point2, q: Point2): number => Math.hypot(p[0] - q[0], p[1] - q[1]);
export const middle = ([a, b]: Segment): Point2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

/** Whether the edge a→b of a counter-clockwise outline faces one of the segments within `reach` (default FRONT_REACH). */
export function frontsSegment(a: Point2, b: Point2, segments: readonly Segment[], reach = FRONT_REACH): boolean {
  const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
  if (length < 0.5) return false;
  const m: Point2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], nx = dz / length, nz = -dx / length;
  return segments.some((segment) => {
    const c = closestOnSegment(m, segment), d = gap(c, m);
    return d <= reach && (d < 0.05 || ((c[0] - m[0]) * nx + (c[1] - m[1]) * nz) / d > 0.5);
  });
}

