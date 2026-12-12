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
      const l = Math.min(a[0], b[0], c[0]), r = Math.max(a[0], b[0], c[0]);
      const n = Math.min(a[1], b[1], c[1]), f = Math.max(a[1], b[1], c[1]);
      if (open.some((p) => p !== a && p !== b && p !== c && p[0] >= l && p[0] <= r && p[1] >= n && p[1] <= f && inTriangle(p, a, b, c))) continue;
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

interface RingBands { minX: number; maxX: number; minZ: number; maxZ: number; inv: number; bands: Float64Array[] }
const BANDS = 24;
const ringBandsCache = new WeakMap<readonly Point2[], RingBands>();

function bandsOfRing(ring: readonly Point2[]): RingBands {
  const cached = ringBandsCache.get(ring);
  if (cached) return cached;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [x, z] of ring) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  const span = maxZ - minZ, inv = span > 0 ? BANDS / span : 0;
  const lists: number[][] = Array.from({ length: BANDS }, () => []);
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!, b = ring[j]!;
    if (a[1] === b[1]) continue;
    const lo = Math.min(a[1], b[1]), hi = Math.max(a[1], b[1]);
    const k0 = Math.max(0, Math.min(BANDS - 1, Math.floor((lo - minZ) * inv)));
    const k1 = Math.max(0, Math.min(BANDS - 1, Math.floor((hi - minZ) * inv)));
    for (let k = k0; k <= k1; k++) lists[k]!.push(a[0], a[1], b[0], b[1]);
  }
  const built: RingBands = { minX, maxX, minZ, maxZ, inv, bands: lists.map((l) => new Float64Array(l)) };
  ringBandsCache.set(ring, built);
  return built;
}

export const pointInRing = (p: Point2, ring: readonly Point2[]): boolean => ringHolds(ring, p[0], p[1]);

/** Whether a point lies inside a ring (even-odd rule); a long ring tests only the edges in the point's band. */
export function ringHolds(ring: readonly Point2[], px: number, pz: number): boolean {
  let hit = false;
  if (ring.length >= 48) {
    const idx = bandsOfRing(ring);
    if (px < idx.minX || px > idx.maxX || pz < idx.minZ || pz > idx.maxZ) return false;
    const edges = idx.bands[Math.max(0, Math.min(BANDS - 1, Math.floor((pz - idx.minZ) * idx.inv)))]!;
    for (let i = 0; i < edges.length; i += 4) {
      const ax = edges[i]!, az = edges[i + 1]!, bx = edges[i + 2]!, bz = edges[i + 3]!;
      if ((az > pz) !== (bz > pz) && px < (bx - ax) * (pz - az) / (bz - az) + ax) hit = !hit;
    }
    return hit;
  }
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!, b = ring[j]!;
    if ((a[1] > pz) !== (b[1] > pz) && px < (b[0] - a[0]) * (pz - a[1]) / (b[1] - a[1]) + a[0]) hit = !hit;
  }
  return hit;
}

/** Whether a point lies inside an area's rings: its outer ring, out of its holes. */
export function ringsHold(rings: readonly (readonly Point2[])[], x: number, z: number): boolean {
  if (!ringHolds(rings[0] ?? [], x, z)) return false;
  for (let i = 1; i < rings.length; i++) if (ringHolds(rings[i]!, x, z)) return false;
  return true;
}

export const ringArea = (ring: readonly Point2[]): number =>
  Math.abs(ring.reduce((sum, p, i) => { const q = ring[(i + 1) % ring.length]!; return sum + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);

/** Inside the outer ring and outside every courtyard. */
export function inFootprint(p: Point2, rings: readonly (readonly Point2[])[]): boolean {
  for (let i = 0; i < rings.length; i++) {
    if (pointInRing(p, rings[i]!) !== (i === 0)) return false;
  }
  return true;
}

/** The part of a ring inside a rectangle (Sutherland-Hodgman): one polygon, empty when they miss. */
export function clipRing(ring: readonly Point2[], [l, r, n, f]: Rect): Point2[] {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]!;
    if (p[0] < minX) minX = p[0];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] < minZ) minZ = p[1];
    if (p[1] > maxZ) maxZ = p[1];
  }
  if (maxX < l || minX > r || maxZ < n || minZ > f) return [];
  if (minX >= l && maxX <= r && minZ >= n && maxZ <= f) return ring.length >= 3 ? [...ring] : [];
  let input: readonly Point2[] = ring;
  for (let side = 0; side < 4; side++) {
    const len = input.length;
    if (len === 0) return [];
    const axis = side < 2 ? 0 : 1;
    const at = side === 0 ? l : side === 1 ? r : side === 2 ? n : f;
    const above = (side & 1) === 0;
    const out: Point2[] = [];
    let a = input[len - 1]!;
    let aIn = above ? a[axis] >= at : a[axis] <= at;
    for (let i = 0; i < len; i++) {
      const b = input[i]!;
      const bIn = above ? b[axis] >= at : b[axis] <= at;
      if (bIn !== aIn) {
        const t = (at - a[axis]) / (b[axis] - a[axis]);
        out.push(axis ? [a[0] + (b[0] - a[0]) * t, at] : [at, a[1] + (b[1] - a[1]) * t]);
      }
      if (bIn) out.push(b);
      a = b;
      aIn = bIn;
    }
    input = out;
  }
  return input.length >= 3 ? (input as Point2[]) : [];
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

// The footprint's edges as flat [ax, az, bx, bz] runs, kept per footprint (its one ring, as a plan's keyhole is, or
// its rings): a room search tests thousands of rectangles against the same footprint.
const edgeRuns = new WeakMap<object, Float64Array>();
function edgesOf(rings: readonly (readonly Point2[])[]): Float64Array {
  const key = rings.length === 1 ? rings[0]! : rings;
  let edges = edgeRuns.get(key);
  if (edges) return edges;
  edges = new Float64Array(rings.reduce((sum, ring) => sum + ring.length, 0) * 4);
  let at = 0;
  for (const ring of rings) for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
    edges[at++] = a[0]; edges[at++] = a[1]; edges[at++] = b[0]; edges[at++] = b[1];
  }
  edgeRuns.set(key, edges);
  return edges;
}

// Liang-Barsky's clip of the segment's parameter range [t0, t1] by one side: false once it is empty.
let t0 = 0, t1 = 1;
function clipSide(p: number, q: number): boolean {
  if (p === 0) return q > 0;
  const t = q / p;
  if (p < 0) t0 = Math.max(t0, t);
  else t1 = Math.min(t1, t);
  return t0 < t1;
}

// Whether segment a-b crosses the open rectangle (Liang-Barsky). A segment wholly on one side of it never does.
function crossesRect(ax: number, az: number, bx: number, bz: number, l: number, r: number, n: number, f: number): boolean {
  if ((ax <= l && bx <= l) || (ax >= r && bx >= r) || (az <= n && bz <= n) || (az >= f && bz >= f)) return false;
  const dx = bx - ax, dz = bz - az;
  t0 = 0;
  t1 = 1;
  return clipSide(-dx, ax - l) && clipSide(dx, r - ax) && clipSide(-dz, az - n) && clipSide(dz, f - az);
}

interface EdgeBands { minZ: number; maxZ: number; inv: number; bands: Float64Array[] }
const edgeBandsCache = new WeakMap<object, EdgeBands>();
function edgeBandsOf(rings: readonly (readonly Point2[])[]): EdgeBands {
  const key = rings.length === 1 ? rings[0]! : rings;
  const cached = edgeBandsCache.get(key);
  if (cached) return cached;
  let minZ = Infinity, maxZ = -Infinity;
  for (const ring of rings) for (const [, z] of ring) {
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  const span = maxZ - minZ, inv = span > 0 ? BANDS / span : 0;
  const lists: number[][] = Array.from({ length: BANDS }, () => []);
  for (const ring of rings) for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
    const lo = Math.min(a[1], b[1]), hi = Math.max(a[1], b[1]);
    const k0 = Math.max(0, Math.min(BANDS - 1, Math.floor((lo - minZ) * inv)));
    const k1 = Math.max(0, Math.min(BANDS - 1, Math.floor((hi - minZ) * inv)));
    for (let k = k0; k <= k1; k++) lists[k]!.push(a[0], a[1], b[0], b[1]);
  }
  const built: EdgeBands = { minZ, maxZ, inv, bands: lists.map((l) => new Float64Array(l)) };
  edgeBandsCache.set(key, built);
  return built;
}

/** Whether a rectangle lies wholly inside a footprint: its centre inside, and no ring edge crossing it. */
export function rectInside(rect: Rect, rings: readonly (readonly Point2[])[]): boolean {
  const [l, r, n, f] = rect;
  if (r <= l || f <= n || !inFootprint([(l + r) / 2, (n + f) / 2], rings)) return false;
  const il = l + 1e-6, ir = r - 1e-6, inear = n + 1e-6, ifar = f - 1e-6;
  const total = rings.reduce((sum, ring) => sum + ring.length, 0);
  if (total >= 48) {
    const idx = edgeBandsOf(rings);
    if (ifar <= idx.minZ || inear >= idx.maxZ) return true;
    const k0 = Math.max(0, Math.min(BANDS - 1, Math.floor((inear - idx.minZ) * idx.inv)));
    const k1 = Math.max(0, Math.min(BANDS - 1, Math.floor((ifar - idx.minZ) * idx.inv)));
    for (let k = k0; k <= k1; k++) {
      const edges = idx.bands[k]!;
      for (let i = 0; i < edges.length; i += 4)
        if (crossesRect(edges[i]!, edges[i + 1]!, edges[i + 2]!, edges[i + 3]!, il, ir, inear, ifar)) return false;
    }
    return true;
  }
  const edges = edgesOf(rings);
  for (let i = 0; i < edges.length; i += 4)
    if (crossesRect(edges[i]!, edges[i + 1]!, edges[i + 2]!, edges[i + 3]!, il, ir, inear, ifar)) return false;
  return true;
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
/** The outer walls a window may open in: those not on a party wall shared with the next flat. */
export function windowWalls(edges: readonly [Point2, Point2][], party: readonly (readonly [Point2, Point2])[] | undefined): [Point2, Point2][] {
  if (!party?.length) return [...edges];
  const near = ([x, z]: Point2, [a, b]: readonly [Point2, Point2]): boolean => {
    const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) < .02;
  };
  return edges.filter(([a, b]) => !party.some((wall) => near(a, wall) && near(b, wall)));
}

export function wallEdges(ring: readonly Point2[]): [Point2, Point2][] {
  const key = (a: Point2, b: Point2): string => a[0] + "," + a[1] + ">" + b[0] + "," + b[1];
  const edges = ring.map((p, i): [Point2, Point2] => [p, ring[(i + 1) % ring.length]!]);
  const seen = new Set(edges.map(([a, b]) => key(a, b)));
  return edges.filter(([a, b]) => !seen.has(key(b, a)) && (a[0] !== b[0] || a[1] !== b[1]));
}
