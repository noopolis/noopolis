// Plane geometry of building footprints in x/z: rings are closed polygons, the outer one counter-clockwise, then any
// courtyards. Pure numbers, shared by the real-map layout and the floors laid out inside its buildings.
import type { Point2 } from "./street-paths-graph.ts";

export type { Point2 };
// Left, right, back and front edges of an axis-aligned rectangle.
export type Rect = [number, number, number, number];

const cross = (a: Point2, b: Point2, c: Point2): number => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

function inTriangle(p: Point2, a: Point2, b: Point2, c: Point2): boolean {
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
      if (open.some((p) => p !== a && p !== b && p !== c && inTriangle(p, a, b, c))) continue;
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

// The long axis of a footprint: the direction of its longest edge, and the extent across and along it.
export function orientedBox(ring: readonly Point2[]): { u: Point2; v: Point2; lo: Point2; hi: Point2 } {
  let u: Point2 = [1, 0], longest = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!, length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length > longest) [longest, u] = [length, [(b[0] - a[0]) / length, (b[1] - a[1]) / length]];
  }
  const v: Point2 = [-u[1], u[0]];
  const lo: Point2 = [Infinity, Infinity], hi: Point2 = [-Infinity, -Infinity];
  for (const [x, z] of ring) {
    const a = x * u[0] + z * u[1], b = x * v[0] + z * v[1];
    lo[0] = Math.min(lo[0], a);
    hi[0] = Math.max(hi[0], a);
    lo[1] = Math.min(lo[1], b);
    hi[1] = Math.max(hi[1], b);
  }
  // The ridge runs along the longer side.
  return hi[0] - lo[0] >= hi[1] - lo[1] ? { u, v, lo, hi } : { u: v, v: [-u[0], -u[1]], lo: [lo[1], -hi[0]], hi: [hi[1], -lo[0]] };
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

/** Inside the outer ring and outside every courtyard. */
export const inFootprint = (p: Point2, rings: readonly (readonly Point2[])[]): boolean =>
  rings.every((ring, i) => pointInRing(p, ring) === (i === 0));

/** The part of a ring inside a rectangle (Sutherland-Hodgman): one polygon, empty when they miss. */
export function clipRing(ring: readonly Point2[], [l, r, n, f]: Rect): Point2[] {
  const edges: [axis: 0 | 1, at: number, keepAbove: boolean][] = [[0, l, true], [0, r, false], [1, n, true], [1, f, false]];
  let out: Point2[] = [...ring];
  for (const [axis, at, above] of edges) {
    const input = out;
    out = [];
    const inside = (p: Point2): boolean => above ? p[axis] >= at : p[axis] <= at;
    for (let i = 0; i < input.length; i++) {
      const a = input[(i + input.length - 1) % input.length]!, b = input[i]!;
      if (inside(b) !== inside(a)) {
        const t = (at - a[axis]) / (b[axis] - a[axis]);
        out.push(axis ? [a[0] + (b[0] - a[0]) * t, at] : [at, a[1] + (b[1] - a[1]) * t]);
      }
      if (inside(b)) out.push(b);
    }
  }
  return out.length >= 3 ? out : [];
}

/** Where a line of constant coordinate (x when axis is 0, else z) runs inside a ring: sorted intervals along the other axis. */
export function lineInside(ring: readonly Point2[], axis: 0 | 1, at: number): [number, number][] {
  const other = axis ? 0 : 1, hits: number[] = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
    if ((a[axis] > at) !== (b[axis] > at)) hits.push(a[other] + (b[other] - a[other]) * (at - a[axis]) / (b[axis] - a[axis]));
  }
  hits.sort((p, q) => p - q);
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < hits.length; i += 2) out.push([hits[i]!, hits[i + 1]!]);
  return out;
}

// Whether segment a-b crosses the open rectangle (Liang-Barsky).
function crossesRect(a: Point2, b: Point2, [l, r, n, f]: Rect): boolean {
  let t0 = 0, t1 = 1;
  const dx = b[0] - a[0], dz = b[1] - a[1];
  for (const [p, q] of [[-dx, a[0] - l], [dx, r - a[0]], [-dz, a[1] - n], [dz, f - a[1]]] as const) {
    if (p === 0) {
      if (q <= 0) return false;
      continue;
    }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 >= t1) return false;
  }
  return true;
}

/** Whether a rectangle lies wholly inside a footprint: its centre inside, and no ring edge crossing it. */
export function rectInside(rect: Rect, rings: readonly (readonly Point2[])[]): boolean {
  const [l, r, n, f] = rect;
  if (r <= l || f <= n || !inFootprint([(l + r) / 2, (n + f) / 2], rings)) return false;
  const inner: Rect = [l + 1e-6, r - 1e-6, n + 1e-6, f - 1e-6];
  return rings.every((ring) => ring.every((a, i) => !crossesRect(a, ring[(i + 1) % ring.length]!, inner)));
}

const signedArea = (ring: readonly Point2[]): number =>
  ring.reduce((sum, p, i) => { const q = ring[(i + 1) % ring.length]!; return sum + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;

// Whether segments a-b and c-d cross at a point inside both.
function crosses(a: Point2, b: Point2, c: Point2, d: Point2): boolean {
  const s1 = cross(a, b, c), s2 = cross(a, b, d), s3 = cross(c, d, a), s4 = cross(c, d, b);
  return s1 * s2 < -1e-12 && s3 * s4 < -1e-12;
}

/** One ring for a footprint with courtyards: each courtyard joined to the outline by a bridge out and back, so
 * clipping, ear clipping and inside tests see the courtyards as outside. A footprint without them is its ring. */
export function keyhole(rings: readonly (readonly Point2[])[]): Point2[] {
  const outer = rings[0] ?? [];
  let merged: Point2[] = signedArea(outer) >= 0 ? [...outer] : [...outer].reverse();
  const holes = rings.slice(1).filter((hole) => hole.length >= 3)
    .map((hole) => signedArea(hole) <= 0 ? [...hole] : [...hole].reverse())
    .sort((a, b) => Math.max(...b.map((p) => p[0])) - Math.max(...a.map((p) => p[0])));
  const edges = (): [Point2, Point2][] => [merged, ...holes].flatMap((ring) => ring.map((p, i): [Point2, Point2] => [p, ring[(i + 1) % ring.length]!]));
  for (const hole of holes) {
    const start = hole.reduce((best, p, i) => p[0] > hole[best]![0] ? i : best, 0), m = hole[start]!, all = edges();
    const order = merged.map((_, i) => i).sort((i, j) => Math.hypot(merged[i]![0] - m[0], merged[i]![1] - m[1]) - Math.hypot(merged[j]![0] - m[0], merged[j]![1] - m[1]));
    const at = order.find((i) => all.every(([c, d]) => !crosses(m, merged[i]!, c, d)));
    if (at === undefined) continue;
    const around = [...hole.slice(start), ...hole.slice(0, start), m];
    merged = [...merged.slice(0, at + 1), ...around, merged[at]!, ...merged.slice(at + 1)];
  }
  return merged;
}

/** The edges of a ring that are walls, leaving out the bridges a keyhole runs both ways. */
export function wallEdges(ring: readonly Point2[]): [Point2, Point2][] {
  const key = (a: Point2, b: Point2): string => a[0] + "," + a[1] + ">" + b[0] + "," + b[1];
  const edges = ring.map((p, i): [Point2, Point2] => [p, ring[(i + 1) % ring.length]!]);
  const seen = new Set(edges.map(([a, b]) => key(a, b)));
  return edges.filter(([a, b]) => !seen.has(key(b, a)) && (a[0] !== b[0] || a[1] !== b[1]));
}
