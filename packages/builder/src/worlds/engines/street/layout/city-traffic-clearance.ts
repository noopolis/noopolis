// Swept-lane, parking-spot, and signal-pole clearance checks against buildings, placed transit stops,
// waiting riders, water polygons, and rails using the shared StopClearanceIndex. Pure layout geometry.
import { insideRing } from "@noopolis/model";
import { RAIL_BALLAST_HALF, TRAM_BED_HALF } from "./city-map-way-width.ts";
import { stopClearanceIndex, type StopClearanceIndex } from "./city-stop-clearance.ts";
import type { CityMap } from "./city-map-data.ts";
import type { DriveSide } from "./city-traffic-config.ts";
import type { Point2 } from "./street-path-types.ts";

const ELEVATED_CANOPY_BASE = 2.0;

function pointInRings(rings: readonly (readonly Point2[])[], x: number, z: number): boolean {
  if (!rings.length || !insideRing([x, z], rings[0]!)) return false;
  for (let i = 1; i < rings.length; i++) if (insideRing([x, z], rings[i]!)) return false;
  return true;
}

/** Axis-aligned footprint box `[minX, maxX, minZ, maxZ]` of a furnished `@station/*` or `@stop/*` mesh. */
export interface StopFootprintBox {
  readonly id: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

const STOP_CELL = 16;
const stopCellKey = (cx: number, cz: number): number => (cx + 4096) * 8192 + (cz + 4096);

/** Placed transit stop obstacles (furniture AABBs and waiting rider poses) in scene XZ coordinates. */
export interface CityStopObstacles {
  readonly boxes: readonly StopFootprintBox[];
  readonly waits: readonly Point2[];
  readonly boxCells?: ReadonlyMap<number, readonly StopFootprintBox[]>;
  readonly waitCells?: ReadonlyMap<number, readonly Point2[]>;
}

export const EMPTY_STOP_OBSTACLES: CityStopObstacles = { boxes: [], waits: [] };

/** Structural subset of `StreetScene` needed to collect placed stop boxes and waiting poses. */
export interface StopSceneLike {
  readonly mesh?: {
    readonly owners?: ReadonlyMap<string, { readonly min: readonly number[]; readonly max: readonly number[] }>;
  } | undefined;
  readonly transit?: {
    readonly stations?: ReadonlyMap<string, { readonly walk?: readonly number[] | undefined }>;
    readonly stopPoses?: ReadonlyMap<string, ReadonlyMap<string, readonly number[]>>;
  } | undefined;
}

/** Collects every furnished `@station/*` / `@stop/*` bounding box and waiting rider pose from `city`. */
export function collectCityStopObstacles(city: StopSceneLike | undefined): CityStopObstacles {
  if (!city) return EMPTY_STOP_OBSTACLES;
  const boxes: StopFootprintBox[] = [];
  const boxCells = new Map<number, StopFootprintBox[]>();
  if (city.mesh?.owners) {
    for (const [id, owner] of city.mesh.owners) {
      if (!/^@(station|stop)\//.test(id)) continue;
      const minX = owner.min[0] ?? 0, maxX = owner.max[0] ?? 0;
      const minZ = owner.min[2] ?? 0, maxZ = owner.max[2] ?? 0;
      if (Number.isFinite(minX) && Number.isFinite(maxX) && Number.isFinite(minZ) && Number.isFinite(maxZ)) {
        const box: StopFootprintBox = { id, minX, maxX, minZ, maxZ };
        boxes.push(box);
        for (let cx = Math.floor((minX - 2) / STOP_CELL), x1 = Math.floor((maxX + 2) / STOP_CELL); cx <= x1; cx++) {
          for (let cz = Math.floor((minZ - 2) / STOP_CELL), z1 = Math.floor((maxZ + 2) / STOP_CELL); cz <= z1; cz++) {
            const k = stopCellKey(cx, cz);
            let arr = boxCells.get(k); if (!arr) boxCells.set(k, (arr = []));
            arr.push(box);
          }
        }
      }
    }
  }
  const waits: Point2[] = [];
  const waitCells = new Map<number, Point2[]>();
  const seenWait = new Set<string>();
  const addWait = (pt: readonly number[] | undefined): void => {
    if (!pt || pt.length < 3 || !Number.isFinite(pt[0]) || !Number.isFinite(pt[2])) return;
    const x = pt[0]!, z = pt[2]!;
    const key = `${Math.round(x * 20)},${Math.round(z * 20)}`;
    if (seenWait.has(key)) return;
    seenWait.add(key);
    const w: Point2 = [x, z];
    waits.push(w);
    const k = stopCellKey(Math.floor(x / STOP_CELL), Math.floor(z / STOP_CELL));
    let arr = waitCells.get(k); if (!arr) waitCells.set(k, (arr = []));
    arr.push(w);
  };
  if (city.transit?.stations) {
    for (const st of city.transit.stations.values()) addWait(st.walk);
  }
  if (city.transit?.stopPoses) {
    for (const poses of city.transit.stopPoses.values()) {
      for (const pose of poses.values()) addWait(pose);
    }
  }
  return boxes.length || waits.length ? { boxes, waits, boxCells, waitCells } : EMPTY_STOP_OBSTACLES;
}

function queryStopNear(
  stops: CityStopObstacles, minX: number, maxX: number, minZ: number, maxZ: number,
): { boxes: readonly StopFootprintBox[]; waits: readonly Point2[] } {
  if (!stops.boxCells || !stops.waitCells) return stops;
  const bx: StopFootprintBox[] = [], wt: Point2[] = [];
  const cx0 = Math.floor(minX / STOP_CELL), cx1 = Math.floor(maxX / STOP_CELL);
  const cz0 = Math.floor(minZ / STOP_CELL), cz1 = Math.floor(maxZ / STOP_CELL);
  for (let cx = cx0; cx <= cx1; cx++) {
    for (let cz = cz0; cz <= cz1; cz++) {
      const k = stopCellKey(cx, cz);
      const b = stops.boxCells.get(k);
      if (b) for (let i = 0; i < b.length; i++) bx.push(b[i]!);
      const w = stops.waitCells.get(k);
      if (w) for (let i = 0; i < w.length; i++) wt.push(w[i]!);
    }
  }
  return { boxes: bx, waits: wt };
}

/** True when `(x, z)` lies within `boxMargin` of a stop box or within `waitRadius` of a waiting pose. */
export function pointHitsStop(
  stops: CityStopObstacles,
  x: number,
  z: number,
  boxMargin = 0.08,
  waitRadius = 0.40,
): boolean {
  for (let i = 0; i < stops.boxes.length; i++) {
    const b = stops.boxes[i]!;
    if (x >= b.minX - boxMargin && x <= b.maxX + boxMargin && z >= b.minZ - boxMargin && z <= b.maxZ + boxMargin) {
      return true;
    }
  }
  const r2 = waitRadius * waitRadius;
  for (let i = 0; i < stops.waits.length; i++) {
    const w = stops.waits[i]!;
    const dx = x - w[0], dz = z - w[1];
    if (dx * dx + dz * dz < r2) return true;
  }
  return false;
}

function pointHitsRail(clearance: StopClearanceIndex, x: number, z: number, kind: "rail" | "any", margin: number): boolean {
  if (kind === "rail") {
    const hit = clearance.nearestRail(x, z, "rail");
    return hit !== undefined && hit.dist < RAIL_BALLAST_HALF + margin;
  }
  const hit = clearance.nearestRail(x, z);
  if (!hit) return false;
  const bed = hit.kind === "tram" ? TRAM_BED_HALF : RAIL_BALLAST_HALF;
  return hit.dist < bed + margin;
}

/** Lateral lane shift matching `laneOffsetXZ` (`0.56 * scale`, right on right-hand drive, left on left-hand drive). */
export const TRAFFIC_LANE_OFFSET_M = 0.56;
/** Maximum road vehicle half-width in model metres (delivery van `1.10 / 2 = 0.55`). */
export const TRAFFIC_VEHICLE_HALF_WIDTH_M = 0.55;

function dist2PointToSeg(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az;
  const len2 = dx * dx + dz * dz;
  if (len2 < 1e-12) return (px - ax) * (px - ax) + (pz - az) * (pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2));
  const qx = ax + dx * t, qz = az + dz * t;
  return (px - qx) * (px - qx) + (pz - qz) * (pz - qz);
}

function segIntersectsAabb(
  ax: number, az: number, bx: number, bz: number,
  minX: number, maxX: number, minZ: number, maxZ: number,
): boolean {
  let t0 = 0, t1 = 1;
  const dx = bx - ax, dz = bz - az;
  const clip = (p: number, q: number): boolean => {
    if (Math.abs(p) < 1e-12) return q >= 0;
    const r = q / p;
    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
    else { if (r < t0) return false; if (r < t1) t1 = r; }
    return true;
  };
  return clip(-dx, ax - minX) && clip(dx, maxX - ax) && clip(-dz, az - minZ) && clip(dz, maxZ - az) && t0 <= t1;
}

/**
 * Checks the full swept vehicle footprint along a directed road link `(ax, az) -> (bx, bz)` shifted
 * by `driveSide` lane offset against ground buildings, placed transit stops, waiting riders, water,
 * and heavy rail tracks.
 */
function checkOneDirClear(
  stops: CityStopObstacles,
  clearance: ReturnType<typeof stopClearanceIndex>,
  localBuildings: readonly { readonly box: readonly [number, number, number, number]; readonly rings: readonly (readonly Point2[])[] }[],
  hasWater: boolean,
  hasRail: boolean,
  ax: number, az: number, bx: number, bz: number,
  dx: number, dz: number, len: number, ux: number, uz: number,
  driveSide: DriveSide, scale: number, stepUnits: number,
): boolean {
  const side = driveSide === "left" ? -1 : 1;
  const rx = -uz * side, rz = ux * side;
  const laneOff = TRAFFIC_LANE_OFFSET_M * scale;
  const halfW = TRAFFIC_VEHICLE_HALF_WIDTH_M * scale;
  const pad = 0.06 * scale;
  const laneAx = ax + rx * laneOff, laneAz = az + rz * laneOff;
  const laneBx = bx + rx * laneOff, laneBz = bz + rz * laneOff;
  const waitClear = halfW + 0.36 * scale, waitClear2 = waitClear * waitClear;
  const maxLat = Math.abs(laneOff) + halfW + pad + 0.45 * scale;
  const segMinX = Math.min(ax, bx) - maxLat, segMaxX = Math.max(ax, bx) + maxLat;
  const segMinZ = Math.min(az, bz) - maxLat, segMaxZ = Math.max(az, bz) + maxLat;
  for (let i = 0; i < stops.waits.length; i++) {
    const w = stops.waits[i]!;
    if (w[0] < segMinX || w[0] > segMaxX || w[1] < segMinZ || w[1] > segMaxZ) continue;
    if (dist2PointToSeg(w[0], w[1], laneAx, laneAz, laneBx, laneBz) < waitClear2) return false;
  }
  const boxClear = halfW + pad + 0.05, boxClear2 = boxClear * boxClear;
  const lateralOffsets = [laneOff - halfW - pad, laneOff, laneOff + halfW + pad];
  for (let i = 0; i < stops.boxes.length; i++) {
    const b = stops.boxes[i]!;
    if (b.maxX < segMinX || b.minX > segMaxX || b.maxZ < segMinZ || b.minZ > segMaxZ) continue;
    for (let li = 0; li < lateralOffsets.length; li++) {
      const lat = lateralOffsets[li]!;
      if (segIntersectsAabb(ax + rx * lat, az + rz * lat, bx + rx * lat, bz + rz * lat, b.minX - 0.05, b.maxX + 0.05, b.minZ - 0.05, b.maxZ + 0.05)) return false;
    }
    if (
      dist2PointToSeg(b.minX, b.minZ, laneAx, laneAz, laneBx, laneBz) < boxClear2 ||
      dist2PointToSeg(b.maxX, b.minZ, laneAx, laneAz, laneBx, laneBz) < boxClear2 ||
      dist2PointToSeg(b.minX, b.maxZ, laneAx, laneAz, laneBx, laneBz) < boxClear2 ||
      dist2PointToSeg(b.maxX, b.maxZ, laneAx, laneAz, laneBx, laneBz) < boxClear2
    ) return false;
  }
  if (!localBuildings.length && !hasWater && !hasRail) return true;
  const steps = Math.max(2, Math.ceil(len / stepUnits));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, cx = ax + dx * t, cz = az + dz * t;
    const checkWater = hasWater && i > 0 && i < steps;
    const checkRail = hasRail && clearance.nearHeavyRailCell(cx, cz);
    for (let li = 0; li < lateralOffsets.length; li++) {
      const lat = lateralOffsets[li]!, x = cx + rx * lat, z = cz + rz * lat;
      for (let bi = 0; bi < localBuildings.length; bi++) {
        const b = localBuildings[bi]!;
        if (x < b.box[0] || x > b.box[1] || z < b.box[2] || z > b.box[3]) continue;
        if (pointInRings(b.rings, x, z)) return false;
      }
      if (checkWater && clearance.inWater(x, z, 0)) return false;
      if (checkRail && pointHitsRail(clearance, x, z, "rail", 0.05)) return false;
    }
  }
  return true;
}

/**
 * Checks forward `(a -> b)` and optionally reverse `(b -> a)` swept vehicle lanes while querying
 * nearby buildings, water cells, and heavy-rail cells only once per segment.
 */
export function sweptLaneClearDirs(
  map: CityMap,
  stops: CityStopObstacles,
  ax: number, az: number, bx: number, bz: number,
  checkReverse: boolean,
  driveSide: DriveSide,
  scale = 0.72,
  stepUnits = 0.75,
  allowWater = false,
): [boolean, boolean] {
  const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
  if (len < 1e-4) return [true, checkReverse];
  const clearance = stopClearanceIndex(map);
  const ux = dx / len, uz = dz / len;
  const maxLat = (TRAFFIC_LANE_OFFSET_M + TRAFFIC_VEHICLE_HALF_WIDTH_M + 0.51) * scale;
  const segMinX = Math.min(ax, bx) - maxLat, segMaxX = Math.max(ax, bx) + maxLat;
  const segMinZ = Math.min(az, bz) - maxLat, segMaxZ = Math.max(az, bz) + maxLat;
  const hasWater = !allowWater && clearance.boxMayHaveWater(segMinX, segMaxX, segMinZ, segMaxZ);
  const hasRail = clearance.boxHasHeavyRail(segMinX, segMaxX, segMinZ, segMaxZ);
  const near = map.buildingsNear((ax + bx) * 0.5, (az + bz) * 0.5, len * 0.5 + maxLat + 1);
  const localBuildings: typeof near = [];
  for (let i = 0; i < near.length; i++) {
    const b = near[i]!;
    if (b.outline || b.hidden || b.base >= ELEVATED_CANOPY_BASE || (b.rings[0]?.length ?? 0) < 3) continue;
    if (b.box[1] < segMinX || b.box[0] > segMaxX || b.box[3] < segMinZ || b.box[2] > segMaxZ) continue;
    const bcx = (b.box[0] + b.box[1]) * 0.5, bcz = (b.box[2] + b.box[3]) * 0.5;
    const bRad = Math.hypot(b.box[1] - b.box[0], b.box[3] - b.box[2]) * 0.5 + maxLat;
    if (Math.abs((bcx - ax) * uz - (bcz - az) * ux) <= bRad) localBuildings.push(b);
  }
  const localStops = queryStopNear(stops, segMinX - 1, segMaxX + 1, segMinZ - 1, segMaxZ + 1);
  if (!hasWater && !hasRail && !localBuildings.length && !localStops.boxes.length && !localStops.waits.length) {
    return [true, checkReverse];
  }
  const fwd = checkOneDirClear(localStops, clearance, localBuildings, hasWater, hasRail, ax, az, bx, bz, dx, dz, len, ux, uz, driveSide, scale, stepUnits);
  const rev = checkReverse && checkOneDirClear(localStops, clearance, localBuildings, hasWater, hasRail, bx, bz, ax, az, -dx, -dz, len, -ux, -uz, driveSide, scale, stepUnits);
  return [fwd, rev];
}

export function sweptLaneClear(
  map: CityMap,
  stops: CityStopObstacles,
  ax: number, az: number, bx: number, bz: number,
  driveSide: DriveSide,
  scale: number,
  stepUnits = 0.75,
  allowWater = false,
): boolean {
  return sweptLaneClearDirs(map, stops, ax, az, bx, bz, false, driveSide, scale, stepUnits, allowWater)[0];
}

/** True when every 0.5-unit sample along `(ax, az) -> (bx, bz)` lies inside a drivable carriageway (`dist <= half`). */
export function chordOnCarriageway(map: CityMap, ax: number, az: number, bx: number, bz: number): boolean {
  const clearance = stopClearanceIndex(map);
  const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
  const steps = Math.max(2, Math.ceil(len / 0.5));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const hit = clearance.nearestRoad(ax + dx * t, az + dz * t);
    if (!hit || hit.dist > hit.half) return false;
  }
  return true;
}

/** True when every 0.5-unit sample along `(ax, az) -> (bx, bz)` stays close to the road centreline (`dist <= maxOffset`). */
export function chordNearCenterline(map: CityMap, ax: number, az: number, bx: number, bz: number, maxOffset = 0.35): boolean {
  const clearance = stopClearanceIndex(map);
  const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
  const steps = Math.max(2, Math.ceil(len / 0.5));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const hit = clearance.nearestRoad(ax + dx * t, az + dz * t);
    if (!hit || hit.dist > Math.min(hit.half * 0.5, maxOffset)) return false;
  }
  return true;
}

/**
 * Checks a parked vehicle box centered at `(x, z)` with `heading` against ground buildings,
 * placed transit stops, waiting riders, water polygons, and both tram and heavy rail tracks.
 */
export function spotFootprintClear(
  map: CityMap,
  stops: CityStopObstacles,
  x: number,
  z: number,
  heading: number,
  halfLen = 1.05,
  halfWidth = 0.50,
  scale = 0.72,
): boolean {
  const clearance = stopClearanceIndex(map);
  const c = Math.cos(heading), s = Math.sin(heading);
  const samples: Point2[] = [
    [x, z],
    [x + c * halfLen - s * halfWidth, z + s * halfLen + c * halfWidth],
    [x + c * halfLen + s * halfWidth, z + s * halfLen - c * halfWidth],
    [x - c * halfLen - s * halfWidth, z - s * halfLen + c * halfWidth],
    [x - c * halfLen + s * halfWidth, z - s * halfLen - c * halfWidth],
    [x + c * halfLen, z + s * halfLen],
    [x - c * halfLen, z - s * halfLen],
    [x - s * halfWidth, z + c * halfWidth],
    [x + s * halfWidth, z - c * halfWidth],
  ];
  const waitRadius = 0.42 * scale;
  for (const [px, pz] of samples) {
    if (clearance.inGroundBuilding(px, pz)) return false;
    if (clearance.inWater(px, pz, 0.12)) return false;
    if (pointHitsStop(stops, px, pz, 0.12, waitRadius)) return false;
    if (pointHitsRail(clearance, px, pz, "any", 0.15)) return false;
  }
  return true;
}

/** Checks a traffic signal pole position against buildings, stops, waiting riders, water, and rails. */
export function polePointClear(
  map: CityMap,
  stops: CityStopObstacles,
  x: number,
  z: number,
  scale = 0.72,
): boolean {
  const clearance = stopClearanceIndex(map);
  if (clearance.inGroundBuilding(x, z)) return false;
  if (clearance.inWater(x, z, 0.15)) return false;
  if (pointHitsStop(stops, x, z, 0.28, 0.50 * scale)) return false;
  if (pointHitsRail(clearance, x, z, "any", 0.18)) return false;
  return true;
}

/** Returns indices of the largest mutually-reachable (strongly connected) road component. */
export function mainRoadComponent(links: readonly { readonly from: number; readonly to: number }[], nodeCount: number): Set<number> {
  const out = new Map<number, number[]>(), inc = new Map<number, number[]>();
  for (const { from, to } of links) {
    let o = out.get(from); if (!o) out.set(from, (o = [])); o.push(to);
    let i = inc.get(to); if (!i) inc.set(to, (i = [])); i.push(from);
  }
  const reach = (adj: Map<number, number[]>, start: number): Set<number> => {
    const seen = new Set<number>([start]), q = [start];
    for (let k = 0; k < q.length; k++) for (const n of adj.get(q[k]!) ?? []) if (!seen.has(n)) { seen.add(n); q.push(n); }
    return seen;
  };
  let best = new Set<number>();
  const checked = new Uint8Array(nodeCount);
  const step = Math.max(1, Math.floor(nodeCount / 24));
  for (let i = 0; i < nodeCount; i += step) {
    if (checked[i]) continue;
    const fwd = reach(out, i), bwd = reach(inc, i);
    const scc = new Set<number>();
    for (const x of fwd) if (bwd.has(x)) { scc.add(x); checked[x] = 1; }
    if (scc.size > best.size) best = scc;
  }
  return best;
}
