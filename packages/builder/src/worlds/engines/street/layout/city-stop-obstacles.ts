// Transit stops and waiting riders as obstacles for road traffic: footprint boxes and wait circles,
// bucketed into a coarse grid so lane, parking and pole checks look only at nearby stops.
import type { Point2 } from "./street-path-types.ts";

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
    readonly obstacleStopPoses?: ReadonlyMap<string, ReadonlyMap<string, readonly number[]>>;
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
  const obstaclePoses = city.transit?.obstacleStopPoses ?? city.transit?.stopPoses;
  if (obstaclePoses) {
    for (const poses of obstaclePoses.values()) {
      for (const pose of poses.values()) addWait(pose);
    }
  }
  return boxes.length || waits.length ? { boxes, waits, boxCells, waitCells } : EMPTY_STOP_OBSTACLES;
}

export function queryStopNear(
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
