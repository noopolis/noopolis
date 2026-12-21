// Rectangle and ring helpers for the garden kit: pure functions, metres.
import { pointInRing, type Point2 } from "../../../shared/layout/index.ts";
import type { HouseRoom } from "./ancient-house-plan.ts";
import type { Anchor, GardenInput, Rect, Side } from "./ancient-garden-types.ts";
import { boxOf, nearestOnRing } from "./city-map-plane.ts";

/** Minimum inscribed open span (metres) after portico/wall margin for a room to be walkable and plantable. */
export const MIN_PLANTABLE_SPAN = 1.5;

export const width = ([l, r]: Rect): number => r - l;
export const depth = ([, , a, b]: Rect): number => b - a;
export const area = (r: Rect): number => Math.max(0, width(r)) * Math.max(0, depth(r));
export const centre = ([l, r, a, b]: Rect): Point2 => [(l + r) / 2, (a + b) / 2];
export const inset = ([l, r, a, b]: Rect, d: number): Rect => [l + d, r - d, a + d, b - d];
export const inflate = (r: Rect, d: number): Rect => inset(r, -d);
export const around = ([x, z]: Point2, hx: number, hz = hx): Rect => [x - hx, x + hx, z - hz, z + hz];
export const overlaps = (p: Rect, q: Rect): boolean => p[0] < q[1] && q[0] < p[1] && p[2] < q[3] && q[2] < p[3];
export const contains = (outer: Rect, p: Rect, eps = 1e-6): boolean =>
  p[0] >= outer[0] - eps && p[1] <= outer[1] + eps && p[2] >= outer[2] - eps && p[3] <= outer[3] + eps;
export const holds = ([l, r, a, b]: Rect, [x, z]: Point2): boolean => x >= l && x <= r && z >= a && z <= b;

/** What is left of `r` when `cut` is taken away: up to four rectangles. */
export function subtract(r: Rect, cut: Rect): Rect[] {
  if (!overlaps(r, cut)) return [r];
  const [l, rt, a, b] = r, [cl, cr, ca, cb] = cut;
  const out: Rect[] = [];
  if (cl > l) out.push([l, cl, a, b]);
  if (cr < rt) out.push([cr, rt, a, b]);
  const x0 = Math.max(l, cl), x1 = Math.min(rt, cr);
  if (ca > a) out.push([x0, x1, a, ca]);
  if (cb < b) out.push([x0, x1, cb, b]);
  return out;
}

/** Mulberry32 seeded by an FNV-1a hash: the same input always lays out the same garden. */
export function rng(seed: string): () => number {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  let s = h >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const along = (compass: GardenInput["compass"], side: Side): Point2 => compass[side];

/** The court side a compass side points at, as the court's own edge (the projection of its direction on the court). */
export function sideAxis(compass: GardenInput["compass"], side: Side): { axis: 0 | 1; sign: 1 | -1 } {
  const [dx, dz] = along(compass, side);
  return Math.abs(dx) >= Math.abs(dz) ? { axis: 0, sign: dx >= 0 ? 1 : -1 } : { axis: 1, sign: dz >= 0 ? 1 : -1 };
}

/** The point on a court edge (side) at fraction t along it, pulled inward by `inset`. t runs from the lower to the higher compass-neighbour. */
export function resolveAnchor(court: Rect, compass: GardenInput["compass"], anchor: Anchor): Point2 {
  const [l, r, a, b] = court;
  const edge = (side: Side, inward: number): [number, number] => {
    const { axis, sign } = sideAxis(compass, side);
    const v = axis === 0 ? (sign > 0 ? r - inward : l + inward) : (sign > 0 ? b - inward : a + inward);
    return [axis, v];
  };
  if ("poolEnd" in anchor) return [(l + r) / 2, (a + b) / 2];
  if ("centre" in anchor) return [(l + r) / 2 + (anchor.dx ?? 0), (a + b) / 2 + (anchor.dz ?? 0)];
  if ("corner" in anchor) {
    const d = anchor.inset ?? 0;
    const ns = edge(anchor.corner[0] as Side, d), ew = edge(anchor.corner[1] as Side, d);
    const p: [number, number] = [0, 0];
    p[ns[0]] = ns[1];
    p[ew[0]] = ew[1];
    return p;
  }
  const [axis, v] = edge(anchor.side, anchor.inset ?? 0);
  const other = axis === 0 ? 1 : 0;
  // t runs along the edge, from the court's lower coordinate to its higher one.
  const lo = other === 0 ? l : a, hi = other === 0 ? r : b;
  const p: [number, number] = [0, 0];
  p[axis] = v;
  p[other] = lo + (hi - lo) * anchor.t;
  return p;
}

/** First hit of the ray from `from` along unit `dir` with a ring, or undefined. */
export function rayHit(ring: readonly Point2[], from: Point2, dir: Point2): Point2 | undefined {
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]!, q = ring[(i + 1) % ring.length]!;
    const ex = q[0] - p[0], ez = q[1] - p[1], det = dir[0] * ez - dir[1] * ex;
    if (Math.abs(det) < 1e-9) continue;
    const px = p[0] - from[0], pz = p[1] - from[1];
    const t = (px * ez - pz * ex) / det, u = (px * dir[1] - pz * dir[0]) / det;
    if (t > 1e-6 && u >= 0 && u <= 1 && t < best) best = t;
  }
  return best < Infinity ? [from[0] + dir[0] * best, from[1] + dir[1] * best] : undefined;
}

/** Nearest point on the boundary of a rectangle, and the inward normal there. */
export function nearestEdge(r: Rect, [x, z]: Point2): { at: Point2; inward: Point2 } {
  const [l, rt, a, b] = r;
  const cx = Math.min(Math.max(x, l), rt), cz = Math.min(Math.max(z, a), b);
  const d = [Math.abs(cx - l), Math.abs(rt - cx), Math.abs(cz - a), Math.abs(b - cz)];
  const i = d.indexOf(Math.min(...d));
  return i === 0 ? { at: [l, cz], inward: [1, 0] } : i === 1 ? { at: [rt, cz], inward: [-1, 0] }
    : i === 2 ? { at: [cx, a], inward: [0, 1] } : { at: [cx, b], inward: [0, -1] };
}

/** A convex ring for a rectangle with its corners cut by `c`, or one end rounded when `apsed`. */
export function shapedRing([l, r, a, b]: Rect, shape: "plain" | "chamfered" | "apsed", c: number): Point2[] {
  if (shape === "plain") return [[l, a], [r, a], [r, b], [l, b]];
  if (shape === "chamfered") {
    return [[l + c, a], [r - c, a], [r, a + c], [r, b - c], [r - c, b], [l + c, b], [l, b - c], [l, a + c]];
  }
  // Apsed: one short end is a half-circle on the larger axis, the other end square.
  const long = r - l >= b - a, ring: Point2[] = [];
  const n = 6;
  if (long) {
    const rad = (b - a) / 2, zc = (a + b) / 2, xs = r - rad;
    ring.push([l, a], [xs, a]);
    for (let i = 1; i < n; i++) { const t = -Math.PI / 2 + Math.PI * i / n; ring.push([xs + rad * Math.cos(t), zc + rad * Math.sin(t)]); }
    ring.push([xs, b], [l, b]);
  } else {
    const rad = (r - l) / 2, xc = (l + r) / 2, zs = b - rad;
    ring.push([l, a], [r, a], [r, zs]);
    for (let i = 1; i < n; i++) { const t = Math.PI * i / n; ring.push([xc + rad * Math.cos(t), zs + rad * Math.sin(t)]); }
    ring.push([l, zs]);
  }
  return ring;
}

/** Largest axis-aligned rectangle inside `room.ring` (excluding holes) inset by portico/wall margin, when
 *  `courtOpening` finds no centred rectangle (L-shaped, irregular or diagonal polygons). Returns undefined only
 *  when no rectangle of at least MIN_PLANTABLE_SPAN (1.5 m) fits inside that walkable margin. */
export function fallbackCourtOpening(room: HouseRoom): Rect | undefined {
  const [l, r, n, f] = boxOf(room.ring);
  const rw = r - l, rd = f - n;
  if (rw < MIN_PLANTABLE_SPAN || rd < MIN_PLANTABLE_SPAN) return undefined;
  const steps = 32, dx = rw / steps, dz = rd / steps;
  const margin = room.use === "peristyle" ? Math.min(1.6, Math.min(rw, rd) * 0.14) : 0.35;
  const ok: boolean[][] = Array.from({ length: steps }, (_, ix) => {
    const x0 = l + ix * dx, x1 = x0 + dx, xm = (x0 + x1) * 0.5;
    return Array.from({ length: steps }, (_, iz) => {
      const z0 = n + iz * dz, z1 = z0 + dz, zm = (z0 + z1) * 0.5;
      if (!pointInRing([xm, zm], room.ring)) return false;
      if (room.holes?.some((h) => pointInRing([xm, zm], h))) return false;
      if (nearestOnRing([xm, zm], room.ring).distance < margin) return false;
      return pointInRing([x0, z0], room.ring) && pointInRing([x1, z0], room.ring)
        && pointInRing([x1, z1], room.ring) && pointInRing([x0, z1], room.ring);
    });
  });
  const heights = new Int32Array(steps);
  let bestArea = 0;
  let best: Rect | undefined;
  for (let ix = 0; ix < steps; ix++) {
    const row = ok[ix]!;
    for (let iz = 0; iz < steps; iz++) heights[iz] = row[iz] ? heights[iz]! + 1 : 0;
    for (let iz = 0; iz < steps; iz++) {
      let minH = heights[iz]!;
      if (!minH) continue;
      for (let jz = iz; jz < steps && heights[jz]! > 0; jz++) {
        if (heights[jz]! < minH) minH = heights[jz]!;
        const w = minH * dx, d = (jz - iz + 1) * dz, a = w * d;
        if (w >= MIN_PLANTABLE_SPAN && d >= MIN_PLANTABLE_SPAN && a > bestArea) {
          bestArea = a;
          best = [l + (ix - minH + 1) * dx, l + (ix + 1) * dx, n + iz * dz, n + (jz + 1) * dz];
        }
      }
    }
  }
  return best;
}
