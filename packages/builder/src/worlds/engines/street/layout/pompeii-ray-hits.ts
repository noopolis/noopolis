// Segment against polygon test for the geometry guards (Moller-Trumbore on a fan of triangles).
import type { Point3 } from "./street-path-types.ts";

// Does the segment a-b cross the polygon? Fan triangles, Moller-Trumbore on the segment.
export function segmentHits(a: Point3, b: Point3, poly: readonly Point3[]): boolean {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
  for (let i = 1; i + 1 < poly.length; i++) {
    const p0 = poly[0]!, p1 = poly[i]!, p2 = poly[i + 1]!;
    const e1 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]] as const, e2 = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]] as const;
    const h = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]] as const;
    const det = e1[0] * h[0] + e1[1] * h[1] + e1[2] * h[2];
    if (Math.abs(det) < 1e-12) continue;
    const s = [a[0] - p0[0], a[1] - p0[1], a[2] - p0[2]] as const, u = (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]) / det;
    if (u < 0 || u > 1) continue;
    const q = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]] as const;
    const v = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det;
    if (v < 0 || u + v > 1) continue;
    const t = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det;
    if (t > 1e-6 && t < 1 - 1e-6) return true;
  }
  return false;
}
