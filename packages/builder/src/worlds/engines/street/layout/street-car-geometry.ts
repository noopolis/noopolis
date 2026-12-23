// Exact 2D car OBB geometry checks shared by street baking, runtime placement, and full-map tests.
// Matches StreetCarLayer's exact transform: rotY = -yaw, length along (sin(-yaw), cos(-yaw)),
// width along (cos(-yaw), -sin(-yaw)).
import { ringsHold, type Point2 } from "../../../shared/layout/index.ts";
import { onWater } from "./city-bridge-arches.ts";
import { onBridgeDeck } from "./city-bridge-decks.ts";
import type { CityMap, MapBuilding, MapWay } from "./city-map-data.ts";
import { CITY_UNIT, WAY_BRIDGE } from "./city-map-format.ts";
import { projectOnSegment } from "./city-map-plane.ts";
import { wayHalfWidth } from "./city-map-way-width.ts";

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

/** True if the car body perimeter or any wheel lies within `marginM` metres of canal water. */
export function carHitsWater(
  map: CityMap, cx: number, cz: number, yaw: number, lengthM: number, widthM: number, marginM = WATER_EDGE_MARGIN_M,
): boolean {
  if (onWater(map, cx, cz)) return true;
  const { fx, fz, rx, rz } = carAxes(yaw);
  const hl = (lengthM * 0.5 + marginM) / CITY_UNIT;
  const hw = (widthM * 0.5 + marginM) / CITY_UNIT;
  const stepsL = Math.max(4, Math.ceil((lengthM + marginM * 2) / 0.35));
  const stepsW = Math.max(3, Math.ceil((widthM + marginM * 2) / 0.35));
  // Dense perimeter sampling every <= 0.35 m catches narrow quay water inlets that sparse corner checks miss.
  for (let i = 0; i <= stepsL; i++) {
    const a = -hl + (2 * hl * i) / stepsL;
    if (onWater(map, cx + fx * a + rx * hw, cz + fz * a + rz * hw)) return true;
    if (onWater(map, cx + fx * a - rx * hw, cz + fz * a - rz * hw)) return true;
  }
  for (let i = 1; i < stepsW; i++) {
    const b = -hw + (2 * hw * i) / stepsW;
    if (onWater(map, cx + fx * hl + rx * b, cz + fz * hl + rz * b)) return true;
    if (onWater(map, cx - fx * hl + rx * b, cz - fz * hl + rz * b)) return true;
  }
  const r = marginM / CITY_UNIT;
  for (const [wx, wz] of carWheelPoints(cx, cz, yaw, lengthM, widthM, CITY_UNIT)) {
    if (onWater(map, wx, wz) || onWater(map, wx + r, wz) || onWater(map, wx - r, wz) || onWater(map, wx, wz + r) || onWater(map, wx, wz - r)) {
      return true;
    }
  }
  return false;
}

/** True when a houseboat's center, all 4 corners, and all 4 edge midpoints lie strictly inside `map.water`. */
export function houseboatFullyOnWater(
  map: CityMap, cx: number, cz: number, yaw: number, lengthM: number, widthM: number, unit = CITY_UNIT,
): boolean {
  const ux = Math.cos(yaw), uz = Math.sin(yaw), vx = -uz, vz = ux;
  const hl = (lengthM * 0.5) / unit, hw = (widthM * 0.5) / unit;
  for (const [a, b] of [[0, 0], [hl, hw], [hl, -hw], [-hl, hw], [-hl, -hw], [hl, 0], [-hl, 0], [0, hw], [0, -hw]] as const) {
    if (!onWater(map, cx + ux * a + vx * b, cz + uz * a + vz * b)) return false;
  }
  return true;
}

const DRIVABLE_WAY_KINDS = new Set(["main", "busway", "street", "service"]);

export interface WaySurfaceQuery {
  onDrivableRoad(x: number, z: number, padM?: number): boolean;
  onCycleway(x: number, z: number, padM?: number): boolean;
  nearDrivableRoad(x: number, z: number, maxEdgeDistM: number): boolean;
  onPlatform(x: number, z: number): boolean;
}

/** Fast spatial-indexed surface classifier for roads, cycleways, and transit platforms. */
export function createWaySurfaceQuery(map: CityMap, cell = 12): WaySurfaceQuery {
  type Seg = readonly [Point2, Point2, number];
  const roadBuckets = new Map<string, Seg[]>();
  const cycleBuckets = new Map<string, Seg[]>();
  const addSeg = (buckets: Map<string, Seg[]>, a: Point2, b: Point2, half: number, extraU: number): void => {
    const r = half + extraU;
    const x0 = Math.floor((Math.min(a[0], b[0]) - r) / cell), x1 = Math.floor((Math.max(a[0], b[0]) + r) / cell);
    const z0 = Math.floor((Math.min(a[1], b[1]) - r) / cell), z1 = Math.floor((Math.max(a[1], b[1]) + r) / cell);
    for (let ix = x0; ix <= x1; ix++) for (let iz = z0; iz <= z1; iz++) {
      const k = `${ix}_${iz}`; let l = buckets.get(k);
      if (!l) buckets.set(k, (l = []));
      l.push([a, b, half]);
    }
  };
  for (const w of map.ways as readonly MapWay[]) {
    if (w.flags & WAY_BRIDGE) continue;
    const isRoad = DRIVABLE_WAY_KINDS.has(w.kind), isCycle = w.kind === "cycleway";
    if (!isRoad && !isCycle) continue;
    const half = wayHalfWidth(w);
    for (let i = 0; i + 1 < w.points.length; i++) {
      if (isRoad) addSeg(roadBuckets, w.points[i]!, w.points[i + 1]!, half, 5 / CITY_UNIT);
      else addSeg(cycleBuckets, w.points[i]!, w.points[i + 1]!, half, 1 / CITY_UNIT);
    }
  }
  const platforms = map.cover.filter((c) => c.kind === "platform");
  const hitBucket = (buckets: Map<string, Seg[]>, x: number, z: number, padU: number): boolean => {
    const list = buckets.get(`${Math.floor(x / cell)}_${Math.floor(z / cell)}`);
    if (!list) return false;
    for (const [a, b, half] of list) if (projectOnSegment([x, z], a, b).distance < half + padU) return true;
    return false;
  };
  return {
    onDrivableRoad: (x, z, padM = 0) => hitBucket(roadBuckets, x, z, padM / CITY_UNIT),
    onCycleway: (x, z, padM = 0) => hitBucket(cycleBuckets, x, z, padM / CITY_UNIT),
    nearDrivableRoad: (x, z, maxEdgeDistM) => hitBucket(roadBuckets, x, z, maxEdgeDistM / CITY_UNIT),
    onPlatform: (x, z) => platforms.some((c) => ringsHold(c.rings, x, z)),
  };
}

interface RoadPiece { readonly a: Point2; readonly b: Point2; readonly half: number }
const ROAD_CELL = 12, ROAD_REACH = 5 / CITY_UNIT, roadGrids = new WeakMap<CityMap, Map<string, RoadPiece[]>>();

function roadGrid(map: CityMap): Map<string, RoadPiece[]> {
  let grid = roadGrids.get(map);
  if (grid) return grid;
  roadGrids.set(map, (grid = new Map()));
  for (const w of map.ways) {
    if (!DRIVABLE_WAY_KINDS.has(w.kind) || w.flags & WAY_BRIDGE) continue;
    const half = wayHalfWidth(w), r = half + ROAD_REACH, cell = (v: number): number => Math.floor(v / ROAD_CELL);
    for (let i = 0; i + 1 < w.points.length; i++) {
      const a = w.points[i]!, b = w.points[i + 1]!, piece = { a, b, half };
      for (let ix = cell(Math.min(a[0], b[0]) - r); ix <= cell(Math.max(a[0], b[0]) + r); ix++) for (let iz = cell(Math.min(a[1], b[1]) - r); iz <= cell(Math.max(a[1], b[1]) + r); iz++) {
        const key = `${ix}_${iz}`, list = grid.get(key);
        if (list) list.push(piece); else grid.set(key, [piece]);
      }
    }
  }
  return grid;
}

/** The carriageway segment whose edge is nearest a point (bridges aside), if one lies within five metres. */
export function nearestRoad(map: CityMap, x: number, z: number): (RoadPiece & { readonly at: Point2; readonly distance: number }) | undefined {
  let best: (RoadPiece & { at: Point2; distance: number }) | undefined, edge = ROAD_REACH;
  for (const piece of roadGrid(map).get(`${Math.floor(x / ROAD_CELL)}_${Math.floor(z / ROAD_CELL)}`) ?? []) {
    const { at, distance } = projectOnSegment([x, z], piece.a, piece.b);
    if (distance - piece.half < edge) { edge = distance - piece.half; best = { ...piece, at, distance }; }
  }
  return best;
}

/** The metres a car standing on a carriageway leaves free beside it, on its wider side. */
export function freeLaneM(map: CityMap, cx: number, cz: number, yaw: number, lengthM: number, widthM: number): number {
  const road = nearestRoad(map, cx, cz);
  if (!road) return Infinity;
  const dx = road.b[0] - road.a[0], dz = road.b[1] - road.a[1], long = Math.hypot(dx, dz);
  const beside = carFootprintPoints(cx, cz, yaw, lengthM, widthM).map(([x, z]) => ((z - road.a[1]) * dx - (x - road.a[0]) * dz) / long);
  const low = Math.min(...beside), high = Math.max(...beside);
  return (low > road.half || high < -road.half ? 2 * road.half : Math.max(low, -high) + road.half) * CITY_UNIT;
}

/** Whether a post at (x, z) stands in the straight way from a parked car's middle out to its road. */
export function postBlocksCar(map: CityMap, cx: number, cz: number, x: number, z: number): boolean {
  const road = nearestRoad(map, cx, cz);
  if (!road || road.distance <= road.half) return false;
  const ux = (road.at[0] - cx) / road.distance, uz = (road.at[1] - cz) / road.distance;
  const out = (x - cx) * ux + (z - cz) * uz, aside = Math.abs((z - cz) * ux - (x - cx) * uz);
  return out > 0 && out < road.distance && aside * CITY_UNIT < 1.1;
}

/** True only when all 4 wheels and corners lie on ONE uniform level surface (no kerb straddling, no cycleway/platform)
 *  and the bay is directly reachable from a drivable road. */
export function carOnUniformSurface(
  query: WaySurfaceQuery, cx: number, cz: number, yaw: number, lengthM: number, widthM: number,
): boolean {
  if (!query.nearDrivableRoad(cx, cz, 4.5)) return false;
  const checkPts = [
    ...carWheelPoints(cx, cz, yaw, lengthM, widthM, CITY_UNIT),
    ...carFootprintPoints(cx, cz, yaw, lengthM, widthM, 0.12, CITY_UNIT),
  ];
  let onRoadCount = 0;
  for (const [x, z] of checkPts) {
    if (query.onCycleway(x, z, 0.15) || query.onPlatform(x, z)) return false;
    if (query.onDrivableRoad(x, z, 0)) onRoadCount++;
  }
  // Every wheel and body corner must stay on the exact same elevation (either all on road or all on bay paving).
  if (onRoadCount !== 0 && onRoadCount !== checkPts.length) return false;
  // Also reject wheels within 0.15 m of the kerb step so no tyre hangs over or sinks into the kerb drop.
  if (onRoadCount === 0) {
    for (const [wx, wz] of carWheelPoints(cx, cz, yaw, lengthM, widthM, CITY_UNIT)) {
      if (query.onDrivableRoad(wx, wz, 0.16)) return false;
    }
  }
  return true;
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
