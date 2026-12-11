// Exact occlusion tests for the parallel axis camera (swept-volume.ts):
// 1) rayOccludesPrism: whether a vertical building prism (footprint polygon + [low, high]) stands between the camera
//    and a focused person.
// 2) prismOccludesFloor: whether a building prism stands between the camera and an open cutaway floor.
import { insetRing, prismCoversPrism, rayRun, sweepMeets } from "./swept-volume.ts";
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

// How far a floor's outline and a building's are drawn in before one may hide the other: a wall shared with the open
// building, or the sliver two mapped walls overlap by, does not stand in front of it.
const FLOOR_INSET = 0.1, OCCLUDER_INSET = 0.25;
// Half the depth of the upright card a person stands for, and how far either side of a focused person must stay clear:
// their body and the room their name takes.
const CARD = 0.02;
export const PERSON_CLEARANCE = 0.5;

/**
 * Whether a vertical prism (`ring`, [low, high]) stands between the camera and `target`, a person standing for an
 * upright card `pad` world units either side of them across the line of sight. Only what the card meets on its way
 * toward the camera counts: a building beside or behind the person, however near, does not hide them.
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
  const run = rayRun(view.front, qy, qy, low, high);
  if (!run) return false;
  const [fx, , fz] = view.front;
  const ax = qx + run[0] * fx, az = qz + run[0] * fz, bx = qx + run[1] * fx, bz = qz + run[1] * fz;
  let rMinX = Infinity, rMaxX = -Infinity, rMinZ = Infinity, rMaxZ = -Infinity;
  for (const [rx, rz] of ring) {
    if (rx < rMinX) rMinX = rx;
    if (rx > rMaxX) rMaxX = rx;
    if (rz < rMinZ) rMinZ = rz;
    if (rz > rMaxZ) rMaxZ = rz;
  }
  if (Math.max(ax, bx) < rMinX - pad || Math.min(ax, bx) > rMaxX + pad ||
      Math.max(az, bz) < rMinZ - pad || Math.min(az, bz) > rMaxZ + pad) return false;
  // Across the line of sight: the camera's right, level; a camera looking straight down takes any level direction.
  let ux = view.right[0], uz = view.right[2], length = Math.hypot(ux, uz);
  if (length < 1e-6) [ux, uz, length] = [1, 0, 1];
  ux /= length; uz /= length;
  const card: ReadonlyPoint2[] = [
    [qx - ux * pad + uz * CARD, qz - uz * pad - ux * CARD],
    [qx + ux * pad + uz * CARD, qz + uz * pad - ux * CARD],
    [qx + ux * pad - uz * CARD, qz + uz * pad + ux * CARD],
    [qx - ux * pad - uz * CARD, qz - uz * pad + ux * CARD],
  ];
  return sweepMeets(card, ring, fx, fz, run[0], run[1]);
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

/** An open floor as the camera sees it: its outline drawn in, the storey over it, its screen hull and how near the
 * camera its nearest point stands along the level line of sight. */
export interface FloorFocus {
  readonly ring: readonly ReadonlyPoint2[];
  readonly low: number;
  readonly high: number;
  readonly hull: readonly ScreenPoint2[];
  readonly nearest: number;
}

/**
 * Whether a vertical building prism (`ring`, `[low, high]`) stands between the camera and some point of an open floor:
 * a camera ray leaving the floor's storey reaches the building before the camera. A neighbour sharing a wall with the
 * floor, or standing behind or beside it out of every such ray, does not. A caller testing one prism against several
 * floors passes its `prismHullOnce` as `hull`.
 */
export function prismOccludesFloor(
  floor: FloorFocus,
  low: number,
  high: number,
  ring: readonly ReadonlyPoint2[],
  view: AxisView,
  hull: () => readonly ScreenPoint2[] = prismHullOnce(ring, low, high, view),
): boolean {
  if (floor.hull.length < 3 || ring.length < 3 || high <= floor.low) return false;
  const [fx, , fz] = view.front;
  // A ray toward the camera only moves on along the level line of sight: a building wholly short of the floor's
  // nearest point there never meets one.
  if (Math.hypot(fx, fz) > 1e-6) {
    let far = -Infinity;
    for (const [x, z] of ring) far = Math.max(far, x * fx + z * fz);
    if (far <= floor.nearest) return false;
  }
  return hullsOverlap(floor.hull, hull()) &&
    prismCoversPrism(floor.ring, floor.low, floor.high, insetRing(ring, OCCLUDER_INSET), low, high, view.front);
}

export function floorFocusHull(ring: readonly ReadonlyPoint2[], floor: number, view: AxisView, storey = DEFAULT_STOREY): FloorFocus {
  const high = floor + storey;
  if (ring.length < 3) return { ring: [], low: floor, high, hull: [], nearest: 0 };
  const [fx, , fz] = view.front;
  let nearest = Infinity;
  for (const [x, z] of ring) nearest = Math.min(nearest, x * fx + z * fz);
  return { ring: insetRing(ring, FLOOR_INSET), low: floor, high, hull: prismScreenHull(ring, floor, high, view), nearest };
}
