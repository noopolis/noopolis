// Exact 2D-projected occlusion tests for the parallel axis camera:
// 1) rayOccludesPrism: checks whether the camera ray from a 3D target point (e.g. a focused agent)
//    intersects or grazes a vertical building prism (footprint polygon + [low, high]).
// 2) prismOccludesFloor: checks whether a building prism stands in front of an open cutaway floor
//    and overlaps its screen hull.
import { inFootprint } from "./footprint-geometry.ts";
import type { AxisView } from "./scene-camera.ts";

export type ReadonlyPoint2 = readonly [number, number];
export type ScreenPoint2 = readonly [number, number];

// A storey over an open floor is what must stay clear when computing building-level ghosts.
const DEFAULT_STOREY = 1.3;

// Horizontal search radius around a target so tall skyscrapers at shallow tilts still enter the query.
export function ghostReach(top: number, focusFloor: number, view: AxisView, baseReach = 12): number {
  const horiz = Math.hypot(view.front[0], view.front[2]);
  const slope = horiz / Math.max(0.14, Math.abs(view.front[1]));
  return baseReach + Math.max(0, top - focusFloor) * Math.min(6, Math.max(1.5, slope));
}

function pointToSegDistSq(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az, lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-12) return (px - ax) * (px - ax) + (pz - az) * (pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
  const cx = ax + t * dx - px, cz = az + t * dz - pz;
  return cx * cx + cz * cz;
}

function cross2(ax: number, az: number, bx: number, bz: number, cx: number, cz: number): number {
  return (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
}

function segmentsIntersect(
  ax: number, az: number, bx: number, bz: number,
  cx: number, cz: number, dx: number, dz: number,
): boolean {
  const d1 = cross2(cx, cz, dx, dz, ax, az);
  const d2 = cross2(cx, cz, dx, dz, bx, bz);
  const d3 = cross2(ax, az, bx, bz, cx, cz);
  const d4 = cross2(ax, az, bx, bz, dx, dz);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true;
  const on = (px: number, pz: number, qx: number, qz: number, rx: number, rz: number): boolean =>
    rx >= Math.min(px, qx) - 1e-9 && rx <= Math.max(px, qx) + 1e-9 &&
    rz >= Math.min(pz, qz) - 1e-9 && rz <= Math.max(pz, qz) + 1e-9;
  if (Math.abs(d1) < 1e-9 && on(cx, cz, dx, dz, ax, az)) return true;
  if (Math.abs(d2) < 1e-9 && on(cx, cz, dx, dz, bx, bz)) return true;
  if (Math.abs(d3) < 1e-9 && on(ax, az, bx, bz, cx, cz)) return true;
  if (Math.abs(d4) < 1e-9 && on(ax, az, bx, bz, dx, dz)) return true;
  return false;
}

function segToSegDistSq(
  ax: number, az: number, bx: number, bz: number,
  cx: number, cz: number, dx: number, dz: number,
): number {
  if (segmentsIntersect(ax, az, bx, bz, cx, cz, dx, dz)) return 0;
  return Math.min(
    pointToSegDistSq(ax, az, cx, cz, dx, dz),
    pointToSegDistSq(bx, bz, cx, cz, dx, dz),
    pointToSegDistSq(cx, cz, ax, az, bx, bz),
    pointToSegDistSq(dx, dz, ax, az, bx, bz),
  );
}

/**
 * Whether the camera ray R(t) = target + t * view.front (t > 0) passes through or within `pad`
 * world units of the vertical prism defined by `ring` and vertical span [low, high].
 */
export function rayOccludesPrism(
  target: readonly [number, number, number],
  low: number,
  high: number,
  ring: readonly ReadonlyPoint2[],
  view: AxisView,
  pad = 1.6,
): boolean {
  if (ring.length < 3) return false;
  const [qx, qy, qz] = target;
  if (high <= qy + 0.05) return false;
  const [fx, fy, fz] = view.front;
  const tMin = fy > 1e-4 ? Math.max(0.05, (low - qy) / fy) : 0.05;
  const tMax = fy > 1e-4 ? (high - qy) / fy : 200;
  if (tMax <= tMin) return false;
  const ax = qx + tMin * fx, az = qz + tMin * fz;
  const bx = qx + tMax * fx, bz = qz + tMax * fz;
  let rMinX = Infinity, rMaxX = -Infinity, rMinZ = Infinity, rMaxZ = -Infinity;
  for (const [rx, rz] of ring) {
    if (rx < rMinX) rMinX = rx;
    if (rx > rMaxX) rMaxX = rx;
    if (rz < rMinZ) rMinZ = rz;
    if (rz > rMaxZ) rMaxZ = rz;
  }
  if (Math.max(ax, bx) < rMinX - pad || Math.min(ax, bx) > rMaxX + pad ||
      Math.max(az, bz) < rMinZ - pad || Math.min(az, bz) > rMaxZ + pad) return false;
  const mutableRing = ring.map(([rx, rz]): [number, number] => [rx, rz]);
  if (inFootprint([ax, az], [mutableRing]) || inFootprint([bx, bz], [mutableRing])) return true;
  const padSq = pad * pad;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]!, q = ring[(i + 1) % ring.length]!;
    if (segToSegDistSq(ax, az, bx, bz, p[0], p[1], q[0], q[1]) <= padSq) return true;
  }
  return false;
}

/** Counter-clockwise convex hull of 2D screen points. */
export function screenHull(points: readonly ScreenPoint2[]): ScreenPoint2[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (sorted.length < 3) return sorted;
  const cross = (o: ScreenPoint2, a: ScreenPoint2, b: ScreenPoint2): number =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: ScreenPoint2[]): ScreenPoint2[] => {
    const out: ScreenPoint2[] = [];
    for (const p of list) {
      while (out.length >= 2 && cross(out[out.length - 2]!, out[out.length - 1]!, p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(sorted), ...half([...sorted].reverse())];
}

/** Whether two convex screen polygons overlap by more than one pixel. */
export function hullsOverlap(a: readonly ScreenPoint2[], b: readonly ScreenPoint2[]): boolean {
  if (a.length < 3 || b.length < 3) return false;
  for (const polygon of [a, b]) {
    for (let i = 0; i < polygon.length; i++) {
      const p = polygon[i]!, q = polygon[(i + 1) % polygon.length]!;
      const nx = q[1] - p[1], ny = p[0] - q[0], length = Math.hypot(nx, ny);
      if (length < 1e-9) continue;
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
      for (const [x, y] of a) {
        const proj = (x * nx + y * ny) / length;
        if (proj < a0) a0 = proj;
        if (proj > a1) a1 = proj;
      }
      for (const [x, y] of b) {
        const proj = (x * nx + y * ny) / length;
        if (proj < b0) b0 = proj;
        if (proj > b1) b1 = proj;
      }
      if (a1 < b0 + 1 || b1 < a0 + 1) return false;
    }
  }
  return true;
}

/** Screen-space convex hull of a vertical prism [low, high] over `ring`. */
export function prismScreenHull(
  ring: readonly ReadonlyPoint2[],
  low: number,
  high: number,
  view: AxisView,
): ScreenPoint2[] {
  const { right, down, scale } = view;
  const screen = (x: number, y: number, z: number): ScreenPoint2 =>
    [(x * right[0] + y * right[1] + z * right[2]) * scale, (x * down[0] + y * down[1] + z * down[2]) * scale];
  return screenHull(ring.flatMap(([x, z]) => [screen(x, low, z), screen(x, high, z)]));
}

/**
 * The prism's screen hull, worked out the first time it is asked for and kept: an open storey of many rooms asks of
 * every building in reach once per room, and sorting a big building's outline each time is what stalled the page.
 */
export function prismHullOnce(ring: readonly ReadonlyPoint2[], low: number, high: number, view: AxisView): () => readonly ScreenPoint2[] {
  let hull: readonly ScreenPoint2[] | undefined;
  return () => (hull ??= prismScreenHull(ring, low, high, view));
}

/**
 * Whether a vertical building prism (`ring`, `[low, high]`, centroid `centre`) stands in front of
 * an open cutaway floor (`floorHull` at height `focusFloor`, reference nearness `middle`) and overlaps it.
 * A caller testing one prism against several floors passes its `prismHullOnce` as `hull`.
 */
export function prismOccludesFloor(
  floorHull: readonly ScreenPoint2[],
  focusFloor: number,
  middle: number,
  centre: ReadonlyPoint2,
  low: number,
  high: number,
  ring: readonly ReadonlyPoint2[],
  view: AxisView,
  hull: () => readonly ScreenPoint2[] = prismHullOnce(ring, low, high, view),
): boolean {
  if (floorHull.length < 3 || ring.length < 3 || high <= focusFloor) return false;
  const { front } = view;
  const nearCentre = centre[0] * front[0] + focusFloor * front[1] + centre[1] * front[2];
  if (nearCentre <= middle) return false;
  return hullsOverlap(floorHull, hull());
}

export function floorFocusHull(ring: readonly ReadonlyPoint2[], floor: number, view: AxisView, storey = DEFAULT_STOREY): {
  hull: ScreenPoint2[];
  middle: number;
} {
  if (ring.length < 3) return { hull: [], middle: 0 };
  let cx = 0, cz = 0;
  for (const [x, z] of ring) {
    cx += x / ring.length;
    cz += z / ring.length;
  }
  const { front } = view;
  return {
    hull: prismScreenHull(ring, floor, floor + storey, view),
    middle: cx * front[0] + floor * front[1] + cz * front[2],
  };
}
