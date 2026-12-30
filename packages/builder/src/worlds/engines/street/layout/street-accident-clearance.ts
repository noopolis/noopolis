// Spatial barrier/parapet index, terrain elevation helpers, and passing-lane clearance for accidents.
import { CITY_UNIT } from "@noopolis/model";
import type { CityMap } from "./city-map-data.ts";
import { WAY_BRIDGE, WAY_TUNNEL } from "./city-map-format.ts";
import { ROAD_Y, WALK_Y } from "./city-map-levels.ts";
import { projectOnSegment } from "./city-map-plane.ts";
import { DRIVABLE_WAYS, deckWidth } from "./city-map-way-width.ts";
import { stopClearanceIndex } from "./city-stop-clearance.ts";
import { sampleRoadRoute, type RoadDriveSide, type ViewRoadRoute } from "./street-traffic-routes.ts";

const U = CITY_UNIT;
const BARRIER_CELL = 16;
const cellKey = (cx: number, cz: number): number => (cx + 32768) * 65536 + (cz + 32768);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth01 = (x: number) => clamp01(x) ** 2 * (3 - 2 * clamp01(x));

export type Point2D = [number, number];
export interface BarrierSeg {
  readonly a: Point2D;
  readonly b: Point2D;
  readonly pad: number;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

export interface BarrierIndex {
  pointBlocked(x: number, z: number, extra?: number, includeBridges?: boolean): boolean;
  segmentBlocked(a: Point2D, b: Point2D, extra?: number, includeBridges?: boolean): boolean;
}

interface TaggedBarrierSeg extends BarrierSeg { readonly bridge: boolean }
const barrierCache = new WeakMap<CityMap, BarrierIndex>();

function segmentsCross(a: Point2D, b: Point2D, c: Point2D, d: Point2D): boolean {
  const cross = (p: Point2D, q: Point2D, r: Point2D) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = cross(a, b, c), d2 = cross(a, b, d), d3 = cross(c, d, a), d4 = cross(c, d, b);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

function segmentDistance(a: Point2D, b: Point2D, c: Point2D, d: Point2D): number {
  if (segmentsCross(a, b, c, d)) return 0;
  return Math.min(
    projectOnSegment(a, c, d).distance,
    projectOnSegment(b, c, d).distance,
    projectOnSegment(c, a, b).distance,
    projectOnSegment(d, a, b).distance,
  );
}

/** Spatial index of physical barriers, yard walls, and bridge parapets/non-drivable bridge decks. */
export function barrierIndex(map: CityMap): BarrierIndex {
  const hit = barrierCache.get(map);
  if (hit) return hit;
  const cells = new Map<number, TaggedBarrierSeg[]>();
  const add = (a: Point2D, b: Point2D, pad: number, bridge = false): void => {
    const seg: TaggedBarrierSeg = {
      a, b, pad, bridge,
      minX: Math.min(a[0], b[0]) - pad, maxX: Math.max(a[0], b[0]) + pad,
      minZ: Math.min(a[1], b[1]) - pad, maxZ: Math.max(a[1], b[1]) + pad,
    };
    const x0 = Math.floor(seg.minX / BARRIER_CELL), x1 = Math.floor(seg.maxX / BARRIER_CELL);
    const z0 = Math.floor(seg.minZ / BARRIER_CELL), z1 = Math.floor(seg.maxZ / BARRIER_CELL);
    for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
      const k = cellKey(cx, cz), list = cells.get(k);
      if (list) list.push(seg); else cells.set(k, [seg]);
    }
  };
  for (const bar of map.barriers) {
    if (bar.kind === "kerb" || bar.points.length < 2) continue;
    for (let i = 0; i + 1 < bar.points.length; i++) add(bar.points[i]!, bar.points[i + 1]!, 0.24, false);
  }
  for (const div of map.yards?.dividers ?? []) {
    if (div.points.length < 2) continue;
    for (let i = 0; i + 1 < div.points.length; i++) add(div.points[i]!, div.points[i + 1]!, 0.24, false);
  }
  for (const way of map.ways) {
    if (!(way.flags & WAY_BRIDGE) || (way.flags & WAY_TUNNEL) || way.points.length < 2) continue;
    const half = deckWidth(way) / 2;
    if (!DRIVABLE_WAYS.has(way.kind)) {
      for (let i = 0; i + 1 < way.points.length; i++) add(way.points[i]!, way.points[i + 1]!, half + 0.22, true);
    } else {
      const off = Math.max(0.2, half - 0.06);
      for (let i = 0; i + 1 < way.points.length; i++) {
        const a = way.points[i]!, b = way.points[i + 1]!;
        const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
        if (len < 1e-4) continue;
        const nx = -dz / len, nz = dx / len;
        for (const side of [-1, 1]) {
          add([a[0] + nx * off * side, a[1] + nz * off * side], [b[0] + nx * off * side, b[1] + nz * off * side], 0.22, true);
        }
      }
    }
  }
  const index: BarrierIndex = {
    pointBlocked(x, z, extra = 0, includeBridges = true) {
      const x0 = Math.floor((x - extra - 1.5) / BARRIER_CELL), x1 = Math.floor((x + extra + 1.5) / BARRIER_CELL);
      const z0 = Math.floor((z - extra - 1.5) / BARRIER_CELL), z1 = Math.floor((z + extra + 1.5) / BARRIER_CELL);
      for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
        for (const seg of cells.get(cellKey(cx, cz)) ?? []) {
          if (!includeBridges && seg.bridge) continue;
          if (x < seg.minX - extra || x > seg.maxX + extra || z < seg.minZ - extra || z > seg.maxZ + extra) continue;
          if (projectOnSegment([x, z], seg.a, seg.b).distance < seg.pad + extra) return true;
        }
      }
      return false;
    },
    segmentBlocked(a, b, extra = 0, includeBridges = true) {
      const minX = Math.min(a[0], b[0]) - extra - 1.5, maxX = Math.max(a[0], b[0]) + extra + 1.5;
      const minZ = Math.min(a[1], b[1]) - extra - 1.5, maxZ = Math.max(a[1], b[1]) + extra + 1.5;
      for (let cx = Math.floor(minX / BARRIER_CELL); cx <= Math.floor(maxX / BARRIER_CELL); cx++) {
        for (let cz = Math.floor(minZ / BARRIER_CELL); cz <= Math.floor(maxZ / BARRIER_CELL); cz++) {
          for (const seg of cells.get(cellKey(cx, cz)) ?? []) {
            if (!includeBridges && seg.bridge) continue;
            if (maxX < seg.minX || minX > seg.maxX || maxZ < seg.minZ || minZ > seg.maxZ) continue;
            if (segmentDistance(a, b, seg.a, seg.b) < seg.pad + extra) return true;
          }
        }
      }
      return false;
    },
  };
  barrierCache.set(map, index);
  return index;
}

/** Road deck height on terrain maps (matches city-ground-ways draped ribbons and street-ground-poses). */
export const terrainRoadY = (map: CityMap | undefined, x: number, z: number): number =>
  ROAD_Y + (map?.hasTerrain ? 0.092 + map.groundOffset(x, z) : 0);

/** Debris height on terrain maps: clear above main road layer (0.411) so glass and parts stay visible. */
export const terrainDebrisY = (map: CityMap | undefined, x: number, z: number): number =>
  ROAD_Y + (map?.hasTerrain ? 0.102 + map.groundOffset(x, z) : 0);

/** Pedestrian height on terrain maps (exact formula of street-ground-poses.ts). */
export const terrainWalkY = (map: CityMap | undefined, x: number, z: number): number =>
  WALK_Y + (map?.hasTerrain ? 0.08 + map.groundOffset(x, z) : 0);

/** C1-smooth lateral passing trajectory around a blocked stretch, plus d(lat)/dd for steering yaw. */
export function lateralAt(d: number, in0: number, in1: number, out0: number, out1: number, shift: number): { lat: number; slope: number } {
  if (!shift || d <= in0 || d >= out1) return { lat: 0, slope: 0 };
  if (d < in1) {
    const span = Math.max(1e-4, in1 - in0), f = (d - in0) / span;
    return { lat: shift * smooth01(f), slope: shift * 6 * f * (1 - f) / span };
  }
  if (d <= out0) return { lat: shift, slope: 0 };
  const span = Math.max(1e-4, out1 - out0), f = (d - out0) / span;
  return { lat: shift * (1 - smooth01(f)), slope: -shift * 6 * f * (1 - f) / span };
}

const passCache = new Map<string, number>();

/** Finds a collision-free lateral passing shift (world units along route normal) tested along the
 * exact `lateralAt` S-curve trajectory `[in0, in1, out0, out1]` for police or tow truck approach. */
export function passingLane(
  route: ViewRoadRoute,
  in0: number,
  in1: number,
  out0: number,
  out1: number,
  wreckHalfM: number,
  vehicleHalfM: number,
  vehicleHalfLenM: number,
  driveSide: RoadDriveSide,
  scale: number,
  map: CityMap | undefined,
  cacheKey?: string,
): number {
  const key = cacheKey ? `${cacheKey}|${map?.city ?? ""}|${driveSide}|${vehicleHalfM.toFixed(2)}` : "";
  if (key) {
    const cached = passCache.get(key);
    if (cached !== undefined) return cached;
  }
  const passSign = driveSide === "left" ? 1 : -1;
  if (!map) {
    const shift = passSign * (Math.max(wreckHalfM, 1.32) + vehicleHalfM + 0.45) / U;
    if (key) passCache.set(key, shift);
    return shift;
  }
  const ground = stopClearanceIndex(map), barriers = barrierIndex(map);
  const start = Math.max(0, in0), end = Math.min(route.length, out1);
  const step = 1.5 / U, hl = vehicleHalfLenM / U, hw = vehicleHalfM / U;
  let fMinX = Infinity, fMaxX = -Infinity, fMinZ = Infinity, fMaxZ = -Infinity;
  for (let d = start; d <= end; d += Math.max(step * 4, (end - start) / 16 || step)) {
    const [rx, , rz] = sampleRoadRoute(route, d, driveSide, scale);
    if (rx < fMinX) fMinX = rx; if (rx > fMaxX) fMaxX = rx;
    if (rz < fMinZ) fMinZ = rz; if (rz > fMaxZ) fMaxZ = rz;
  }
  const [rxE, , rzE] = sampleRoadRoute(route, end, driveSide, scale);
  fMinX = Math.min(fMinX, rxE) - 12; fMaxX = Math.max(fMaxX, rxE) + 12;
  fMinZ = Math.min(fMinZ, rzE) - 12; fMaxZ = Math.max(fMaxZ, rzE) + 12;
  const nearFurn = map.furniture.filter(f => f.kind !== "crossing" && f.at[0] >= fMinX && f.at[0] <= fMaxX && f.at[1] >= fMinZ && f.at[1] <= fMaxZ);
  const candidates: number[] = [];
  for (const halfM of wreckHalfM < 1.32 ? [1.32, 1.28, wreckHalfM] : [wreckHalfM]) {
    const baseShiftM = halfM + vehicleHalfM + 0.08;
    for (const sign of [passSign, -passSign]) {
      for (const extra of [0.64, 0.38, 0.20, 0.08, 0.0, 1.10, 1.50]) candidates.push(sign * (baseShiftM + extra) / U);
      if (halfM === 1.28) candidates.push(sign * (1.28 + vehicleHalfM + 0.01) / U);
    }
  }
  const clearAt = (d: number, lat: number, slope: number): boolean => {
    if (Math.abs(lat) <= 0.05) return true;
    const [x0, , z0, bh] = sampleRoadRoute(route, d, driveSide, scale);
    const cx = x0 - Math.sin(bh) * lat, cz = z0 + Math.cos(bh) * lat;
    const h = bh + Math.atan2(slope, 1), c = Math.cos(h), s = Math.sin(h);
    if (ground.inGroundBuilding(cx, cz)) return false;
    const onBridge = ground.inWater(x0, z0, 0.2);
    if (!onBridge && ground.inWater(cx, cz, hw)) return false;
    const corners: Point2D[] = [
      [cx + c * hl - s * hw, cz + s * hl + c * hw],
      [cx + c * hl + s * hw, cz + s * hl - c * hw],
      [cx - c * hl + s * hw, cz - s * hl - c * hw],
      [cx - c * hl - s * hw, cz - s * hl + c * hw],
    ];
    for (let i = 0; i < 4; i++) {
      const a = corners[i]!, b = corners[(i + 1) % 4]!;
      if (ground.inGroundBuilding(a[0], a[1]) || ground.segmentHitsBuilding(a, b)) return false;
      if (Math.abs(lat) > 0.05 && (barriers.pointBlocked(a[0], a[1], 0.02, false) || barriers.segmentBlocked(a, b, 0.02, false))) return false;
    }
    const local = ground.localObstacles([cx, cz], hl + hw + 1.5);
    const hitPoint = (px: number, pz: number, padM: number): boolean => {
      const dx = (px - cx) * U, dz = (pz - cz) * U;
      const ox = Math.max(0, Math.abs(dx * c + dz * s) - vehicleHalfLenM);
      const oz = Math.max(0, Math.abs(-dx * s + dz * c) - vehicleHalfM);
      return Math.hypot(ox, oz) < padM;
    };
    for (const tr of local.trees) if (hitPoint(tr[0], tr[1], 0.20)) return false;
    for (const f of nearFurn) {
      if (Math.abs(f.at[0] - cx) > 6 || Math.abs(f.at[1] - cz) > 6) continue;
      if (hitPoint(f.at[0], f.at[1], 0.14)) return false;
    }
    return true;
  };
  let best = 0;
  for (const shift of candidates) {
    let ok = true;
    for (let d = start; d <= end; d += step) {
      const { lat, slope } = lateralAt(d, in0, in1, out0, out1, shift);
      if (!clearAt(d, lat, slope)) { ok = false; break; }
    }
    if (ok) {
      const { lat, slope } = lateralAt(end, in0, in1, out0, out1, shift);
      if (clearAt(end, lat, slope)) { best = shift; break; }
    }
  }
  if (key) {
    if (passCache.size > 256) passCache.delete(passCache.keys().next().value!);
    passCache.set(key, best);
  }
  return best;
}

export interface TransitBox { readonly x: number; readonly z: number; readonly long: number; readonly wide: number }

/** Clamps a same-lane police stop behind any bus or tram already queued on `route` before `qTail`. */
export function rearTransitLimit(
  route: ViewRoadRoute, qTail: number, baseStop: number, currentD: number, approaching: boolean,
  driveSide: RoadDriveSide, scale: number, transit: readonly TransitBox[] | undefined,
): number {
  if (!transit?.length) return baseStop;
  const lo = Math.max(0, qTail - 75 / U), hi = Math.min(route.length, qTail + 4 / U);
  let cap = baseStop;
  for (const tb of transit) {
    let bestD = -1, bestDist = Infinity;
    for (let s = lo; s <= hi; s += 1.5 / U) {
      const [sx, , sz] = sampleRoadRoute(route, s, driveSide, scale);
      const dist = Math.hypot(tb.x - sx, tb.z - sz);
      if (dist < bestDist) { bestDist = dist; bestD = s; }
    }
    if (bestD >= 0 && bestDist < tb.wide + 1.15 / U && (bestD > baseStop - 4.5 / U || (approaching && bestD >= currentD - 2.35 / U))) {
      cap = Math.min(cap, Math.max(2 / U, bestD - tb.long - 4.0 / U));
    }
  }
  return cap;
}
