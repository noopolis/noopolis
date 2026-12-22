// Exact 2D car OBB geometry checks shared by street baking, runtime placement, and full-map tests.
// Matches StreetCarLayer's exact transform: rotY = -yaw, length along (sin(-yaw), cos(-yaw)),
// width along (cos(-yaw), -sin(-yaw)).
import { ringsHold, type Point2 } from "../../../shared/layout/index.ts";
import { onWater } from "./city-bridge-arches.ts";
import { onBridgeDeck } from "./city-bridge-decks.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";

export const WATER_EDGE_MARGIN_M = 0.25;
export const BUILDING_CLEAR_M = 0.30;
export const OBSTACLE_CLEAR_M = 0.30;
export const TREE_TRUNK_RADIUS_M = 0.34;

export interface CarAxes {
  readonly fx: number;
  readonly fz: number;
  readonly rx: number;
  readonly rz: number;
}

/** Forward (+length) and right (+width) unit vectors matching StreetCarLayer (`rotY = -yaw`). */
export function carAxes(yaw: number): CarAxes {
  const rotY = -yaw;
  return { fx: Math.sin(rotY), fz: Math.cos(rotY), rx: Math.cos(rotY), rz: -Math.sin(rotY) };
}

/** 4 wheels + 4 body corners + 4 mid-edges + center, expanded outward by `padM` metres. */
export function carFootprintPoints(
  cx: number, cz: number, yaw: number, lengthM: number, widthM: number, padM = 0, unit = CITY_UNIT,
): Point2[] {
  const { fx, fz, rx, rz } = carAxes(yaw);
  const hl = (lengthM * 0.5 + padM) / unit;
  const hw = (widthM * 0.5 + padM) / unit;
  return [
    [cx, cz],
    [cx + fx * hl + rx * hw, cz + fz * hl + rz * hw],
    [cx + fx * hl - rx * hw, cz + fz * hl - rz * hw],
    [cx - fx * hl + rx * hw, cz - fz * hl + rz * hw],
    [cx - fx * hl - rx * hw, cz - fz * hl - rz * hw],
    [cx + fx * hl, cz + fz * hl],
    [cx - fx * hl, cz - fz * hl],
    [cx + rx * hw, cz + rz * hw],
    [cx - rx * hw, cz - rz * hw],
  ];
}

/** Exact 4 wheel ground-contact points in map units. */
export function carWheelPoints(
  cx: number, cz: number, yaw: number, lengthM: number, widthM: number, unit = CITY_UNIT,
): Point2[] {
  const { fx, fz, rx, rz } = carAxes(yaw);
  const wl = (lengthM * 0.34) / unit;
  const ww = (widthM * 0.44) / unit;
  return [
    [cx + fx * wl + rx * ww, cz + fz * wl + rz * ww],
    [cx + fx * wl - rx * ww, cz + fz * wl - rz * ww],
    [cx - fx * wl + rx * ww, cz - fz * wl + rz * ww],
    [cx - fx * wl - rx * ww, cz - fz * wl - rz * ww],
  ];
}

/** True if the car body or any wheel lies within `marginM` metres of canal water. */
export function carHitsWater(
  map: CityMap, cx: number, cz: number, yaw: number, lengthM: number, widthM: number, marginM = WATER_EDGE_MARGIN_M,
): boolean {
  const pts = carFootprintPoints(cx, cz, yaw, lengthM, widthM, marginM, CITY_UNIT);
  for (const [x, z] of pts) if (onWater(map, x, z)) return true;
  // Also ring-sample each wheel at marginM in 4 cardinal directions to guard narrow quay indentations.
  const r = marginM / CITY_UNIT;
  for (const [wx, wz] of carWheelPoints(cx, cz, yaw, lengthM, widthM, CITY_UNIT)) {
    if (onWater(map, wx, wz) || onWater(map, wx + r, wz) || onWater(map, wx - r, wz) || onWater(map, wx, wz + r) || onWater(map, wx, wz - r)) {
      return true;
    }
  }
  return false;
}

/** True if any part of the car body (expanded by `marginM`) sits on a bridge deck. */
export function carHitsBridge(
  map: CityMap, cx: number, cz: number, yaw: number, lengthM: number, widthM: number, marginM = 0.25,
): boolean {
  for (const [x, z] of carFootprintPoints(cx, cz, yaw, lengthM, widthM, marginM, CITY_UNIT)) {
    if (onBridgeDeck(map, x, z)) return true;
  }
  return false;
}

function pointToSegDistM(px: number, pz: number, ax: number, az: number, bx: number, bz: number, unit: number): number {
  const vx = bx - ax, vz = bz - az, l2 = vx * vx + vz * vz;
  const t = l2 > 1e-12 ? Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / l2)) : 0;
  return Math.hypot(px - (ax + t * vx), pz - (az + t * vz)) * unit;
}

function segIntersects(a: Point2, b: Point2, c: Point2, d: Point2): boolean {
  const cross = (p: Point2, q: Point2, r: Point2): number => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = cross(a, b, c), d2 = cross(a, b, d), d3 = cross(c, d, a), d4 = cross(c, d, b);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/** True if the car body outline intersects or comes within `marginM` metres of any building footprint. */
export function carHitsBuilding(
  buildings: readonly MapBuilding[], cx: number, cz: number, yaw: number, lengthM: number, widthM: number, marginM = BUILDING_CLEAR_M,
): boolean {
  const reachU = (Math.hypot(lengthM, widthM) * 0.5 + marginM) / CITY_UNIT;
  const { fx, fz, rx, rz } = carAxes(yaw);
  const hl = lengthM * 0.5, hw = widthM * 0.5;
  const pts = carFootprintPoints(cx, cz, yaw, lengthM, widthM, marginM, CITY_UNIT);
  const bodyCorners = carFootprintPoints(cx, cz, yaw, lengthM, widthM, 0, CITY_UNIT);
  const quad: readonly [Point2, Point2, Point2, Point2] = [bodyCorners[1]!, bodyCorners[2]!, bodyCorners[4]!, bodyCorners[3]!];

  for (const b of buildings) {
    if (b.hidden || b.use === "houseboat") continue;
    const [l, r, n, f] = b.box;
    if (cx + reachU < l || cx - reachU > r || cz + reachU < n || cz - reachU > f) continue;
    for (const [x, z] of pts) if (ringsHold(b.rings, x, z)) return true;
    for (const ring of b.rings) {
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i]!, c = ring[(i + 1) % ring.length]!;
        const dx = (a[0] - cx) * CITY_UNIT, dz = (a[1] - cz) * CITY_UNIT;
        const along = Math.abs(dx * fx + dz * fz), across = Math.abs(dx * rx + dz * rz);
        if (Math.hypot(Math.max(0, along - hl), Math.max(0, across - hw)) < marginM) return true;
        for (let k = 0; k < 4; k++) {
          const q0 = quad[k]!, q1 = quad[(k + 1) % 4]!;
          if (pointToSegDistM(q0[0], q0[1], a[0], a[1], c[0], c[1], CITY_UNIT) < marginM) return true;
          if (segIntersects(q0, q1, a, c)) return true;
        }
      }
    }
  }
  return false;
}

/** Exact OBB clearance in metres from car body outline to point (px, pz). */
export function carPointClearanceM(
  cx: number, cz: number, yaw: number, lengthM: number, widthM: number, px: number, pz: number, unit = CITY_UNIT,
): number {
  const { fx, fz, rx, rz } = carAxes(yaw);
  const dx = (px - cx) * unit, dz = (pz - cz) * unit;
  return Math.hypot(Math.max(0, Math.abs(dx * fx + dz * fz) - lengthM * 0.5), Math.max(0, Math.abs(dx * rx + dz * rz) - widthM * 0.5));
}

/** Exact 2D Separating Axis Theorem OBB-vs-OBB overlap test between two cars with `gapM` air gap. */
export function carOverlapsCar(
  ax: number, az: number, aYaw: number, aLenM: number, aWidM: number,
  bx: number, bz: number, bYaw: number, bLenM: number, bWidM: number,
  gapM = 0.25, unit = CITY_UNIT,
): boolean {
  const dx = (bx - ax) * unit, dz = (bz - az) * unit;
  const maxR = (Math.hypot(aLenM, aWidM) + Math.hypot(bLenM, bWidM)) * 0.5 + gapM;
  if (dx * dx + dz * dz >= maxR * maxR) return false;
  const a = carAxes(aYaw), b = carAxes(bYaw);
  const ahl = aLenM * 0.5 + gapM * 0.5, ahw = aWidM * 0.5 + gapM * 0.5;
  const bhl = bLenM * 0.5 + gapM * 0.5, bhw = bWidM * 0.5 + gapM * 0.5;
  const axes: readonly [number, number][] = [[a.fx, a.fz], [a.rx, a.rz], [b.fx, b.fz], [b.rx, b.rz]];
  for (const [ux, uz] of axes) {
    const dist = Math.abs(dx * ux + dz * uz);
    const ra = Math.abs(a.fx * ux + a.fz * uz) * ahl + Math.abs(a.rx * ux + a.rz * uz) * ahw;
    const rb = Math.abs(b.fx * ux + b.fz * uz) * bhl + Math.abs(b.rx * ux + b.rz * uz) * bhw;
    if (dist >= ra + rb) return false;
  }
  return true;
}
