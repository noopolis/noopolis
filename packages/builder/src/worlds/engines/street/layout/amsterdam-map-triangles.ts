// Triangles of a simple polygon by ear clipping, for the few footprints the scene draws itself (its places).
// The view's backdrop triangulates the whole map with three.js instead.
import type { Point2 } from "./street-path-types.ts";

const cross = (a: Point2, b: Point2, c: Point2): number => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

function inside(p: Point2, a: Point2, b: Point2, c: Point2): boolean {
  return cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0;
}

/** Triangles (as point triples) covering a simple polygon given counter-clockwise in x/z. */
export function earClip(ring: readonly Point2[]): [Point2, Point2, Point2][] {
  const points = ring.filter((p, i) => { const q = ring[(i + 1) % ring.length]!; return p[0] !== q[0] || p[1] !== q[1]; });
  const area = points.reduce((sum, p, i) => { const q = points[(i + 1) % points.length]!; return sum + p[0] * q[1] - q[0] * p[1]; }, 0);
  const open = area >= 0 ? [...points] : [...points].reverse();
  const out: [Point2, Point2, Point2][] = [];
  let guard = open.length * open.length + 8;
  while (open.length > 3 && guard-- > 0) {
    let clipped = false;
    for (let i = 0; i < open.length; i++) {
      const a = open[(i + open.length - 1) % open.length]!, b = open[i]!, c = open[(i + 1) % open.length]!;
      if (cross(a, b, c) <= 1e-9) continue;
      if (open.some((p) => p !== a && p !== b && p !== c && inside(p, a, b, c))) continue;
      out.push([a, b, c]);
      open.splice(i, 1);
      clipped = true;
      break;
    }
    // A degenerate remainder (collinear points) is closed as a fan.
    if (!clipped) break;
  }
  for (let i = 1; i + 1 < open.length; i++) out.push([open[0]!, open[i]!, open[i + 1]!]);
  return out;
}
