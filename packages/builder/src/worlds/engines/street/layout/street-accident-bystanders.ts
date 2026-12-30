// Waiting at the nearest free kerb keeps a person or a bicycle outside the moving line of a crash.
import { CITY_UNIT } from "@noopolis/model";
import type { CrashAppearance } from "../../../shared/layout/index.ts";
import { PEOPLE_SCALE } from "./city-map-levels.ts";
import { projectOnSegment } from "./city-map-plane.ts";
import type { CityMap } from "./city-map-data.ts";
import { stopClearanceIndex } from "./city-stop-clearance.ts";
import { barrierIndex, terrainWalkY, type BarrierIndex, type Point2D } from "./street-accident-clearance.ts";

interface Vehicle {
  readonly at?: ArrayLike<number> | undefined;
  readonly mode?: string | undefined;
  readonly heading?: number | undefined;
  readonly damage?: Partial<Pick<CrashAppearance, "driver" | "right" | "dents">> | undefined;
  readonly tow?: unknown;
  readonly response?: unknown;
  readonly waiting?: unknown;
  readonly moving?: boolean | undefined;
}
const UNIT = 1 / CITY_UNIT;

type Spot = [number, number];
interface Exit { readonly path: readonly Spot[]; readonly length: number }
const destinations = new WeakMap<object, Exit>();

function pathLength(pts: readonly Point2D[]): number {
  let total = 0;
  for (let i = 0; i + 1 < pts.length; i++) total += Math.hypot(pts[i + 1]![0] - pts[i]![0], pts[i + 1]![1] - pts[i]![1]);
  return total;
}

function samplePath(pts: readonly Point2D[], dist: number): { at: Spot; heading: number } {
  let left = Math.max(0, dist);
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]!, b = pts[i + 1]!, dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
    if (left <= len || i + 2 === pts.length) {
      const f = len > 1e-6 ? Math.min(1, left / len) : 1;
      return { at: [a[0] + dx * f, a[1] + dz * f], heading: Math.atan2(dz, dx) };
    }
    left -= len;
  }
  const end = pts[pts.length - 1]!;
  return { at: [end[0], end[1]], heading: 0 };
}

/** Stop furniture needs far more room than a person. Check the actual walk against trunks,
 * posts, barriers and bridge parapets, and the destination against walls, lanes and tracks. */
function wayOut(x: number, z: number, c: number, s: number, side: number, map?: CityMap): Exit | undefined {
  const ground = map && stopClearanceIndex(map);
  const barriers: BarrierIndex | undefined = map && barrierIndex(map);
  const obstacles = ground?.localObstacles([x, z], 12).trees.slice() ?? [];
  if (map) for (const { kind, at } of map.furniture) {
    if (kind !== "crossing" && Math.abs(at[0] - x) < 12 && Math.abs(at[1] - z) < 12) obstacles.push(at);
  }
  const bridge = ground?.inWater(x, z, .2);
  const legClear = (a: Spot, b: Spot) =>
    !ground?.segmentHitsBuilding(a, b)
    && !barriers?.segmentBlocked(a, b)
    && !obstacles.some(p => projectOnSegment(p, a, b).distance < .21);
  let bridgeEdge: Exit | undefined;
  const shifts = [0, -.7, .7, -1.5, 1.5, -3, 3, -5.5, 5.5, -9, 9];
  for (const exitSide of [side, -side]) {
    const doorBase: Spot = [x - s * exitSide * 1.7 * UNIT, z + c * exitSide * 1.7 * UNIT];
    for (let n = 0; n <= 44; n++) {
      const d = (1.75 + n * .5) * UNIT * exitSide;
      for (const shiftM of shifts) {
        const shift = shiftM * UNIT;
        const a = x - s * d + c * shift, b = z + c * d + s * shift;
        const blocked = ground?.pointViolations(a, b) ?? [];
        if (blocked.some(k => k === "building" || k === "tram" || k === "rail" || (k === "water" && !bridge))) continue;
        if (barriers?.pointBlocked(a, b)) continue;
        const nearRoad = ground?.nearestRoad(a, b);
        if (blocked.includes("water") && (!nearRoad || nearRoad.dist > nearRoad.half + .4)) continue;
        const onRoad = blocked.includes("road") || Boolean(nearRoad && nearRoad.dist < nearRoad.half + .08);
        if (onRoad && !bridge) continue;
        const pavement: Spot = [a, b];
        const door: Spot = [doorBase[0] + c * (Math.abs(shiftM) <= 1.5 ? shift * .5 : 0),
          doorBase[1] + s * (Math.abs(shiftM) <= 1.5 ? shift * .5 : 0)];
        let path: Spot[] | undefined;
        if (legClear(door, pavement)) path = [door, pavement];
        else if (Math.abs(shiftM) > .2) {
          const mid: Spot = [doorBase[0] + c * shift, doorBase[1] + s * shift];
          if (legClear(doorBase, mid) && legClear(mid, pavement)) path = [doorBase, mid, pavement];
        }
        if (!path) continue;
        const len = pathLength(path);
        if (len < 1e-4) continue;
        if (!onRoad && n >= 2) return { path, length: len };
        if (bridge && (!bridgeEdge || (nearRoad && nearRoad.dist >= nearRoad.half - .12))) bridgeEdge = { path, length: len };
      }
    }
  }
  return bridgeEdge;
}

function stepOut(car: Vehicle, map?: CityMap) {
  const state = car.damage?.driver;
  if (!car.at || !state || state === "gone") return [];
  const h = car.heading ?? 0, c = Math.cos(h), s = Math.sin(h), side = car.damage?.right ? -1 : 1;
  const x = car.at[0]!, z = car.at[2]!, key = car.damage?.dents;
  let exit = key && destinations.get(key);
  if (!exit) {
    exit = wayOut(x, z, c, s, side, map);
    if (!exit) return [];
    if (map && key) destinations.set(key, exit);
  }
  const walkSpeed = 1.25 * UNIT, end = exit.path[exit.path.length - 1]!;
  if (state.board) {
    if (state.board.in <= 0) return [];
    const target: Spot = [state.board.at[0], state.board.at[1]];
    const barriers = map && barrierIndex(map), ground = map && stopClearanceIndex(map);
    const direct = !barriers?.segmentBlocked(end, target) && !ground?.segmentHitsBuilding(end, target);
    const boardPath: Spot[] = direct ? [end, target] : [...exit.path.slice().reverse(), target];
    const boardLen = pathLength(boardPath);
    const speed = Math.max(walkSpeed, boardLen / 6.0);
    const boardSec = Math.max(1.2, boardLen / speed);
    if (state.board.in < boardSec) {
      const walked = (boardSec - state.board.in) * speed;
      const sample = samplePath(boardPath, walked);
      return [{ id: state.id, mode: "walk", at: [sample.at[0], terrainWalkY(map, sample.at[0], sample.at[1]), sample.at[1]],
        heading: sample.heading, moving: true, stride: walked, scale: PEOPLE_SCALE }];
    }
  }
  const backSec = exit.length / walkSpeed, returning = state.returningIn;
  if (returning !== undefined && returning <= 0) return [];
  const goingBack = returning !== undefined && returning < backSec;
  const dist = goingBack ? Math.max(0, returning * walkSpeed) : Math.min(exit.length, Math.max(0, state.elapsed) * walkSpeed);
  const moving = goingBack || dist < exit.length - 1e-5;
  const sample = samplePath(exit.path, dist);
  const heading = moving ? sample.heading + (goingBack ? Math.PI : 0) : Math.atan2(z - end[1], x - end[0]);
  return [{ id: state.id, mode: "walk", at: [sample.at[0], terrainWalkY(map, sample.at[0], sample.at[1]), sample.at[1]],
    heading, moving, stride: moving ? (goingBack ? exit.length - dist : dist) : 0, scale: PEOPLE_SCALE }];
}

export const driversOnFoot = (vehicles: readonly Vehicle[], map?: CityMap) => vehicles.flatMap(v => stepOut(v, map));

export function bystanders(vehicles: readonly Vehicle[], map?: CityMap) {
  const hazards = vehicles.filter(v => v.at && (v.damage || v.tow));
  if (!hazards.length) return;
  const near = (x: number, z: number, range: number) => hazards.some(v => Math.abs(x - v.at![0]!) < range && Math.abs(z - v.at![2]!) < range);
  const local = vehicles.flatMap(v => {
    if (!v.at || !near(v.at[0]!, v.at[2]!, 36)) return [];
    const h = v.heading ?? 0;
    return [{ x: v.at[0]!, z: v.at[2]!, c: Math.cos(h), s: Math.sin(h), ahead: v.moving ? 5 * UNIT : 0,
      half: (v.tow ? 4.65 : v.mode === "bus" ? 7 : v.mode === "van" ? 3.1 : 2.6) * UNIT }];
  });
  const waiting: [number, number][] = [];
  const inLane = (x: number, z: number, r: number, anticipate = true) => local.find(p => {
    const dx = x - p.x, dz = z - p.z, along = dx * p.c + dz * p.s;
    return along > -p.half - r && along < p.half + r + (anticipate ? p.ahead : 0) && Math.abs(dx * p.s - dz * p.c) < 1.15 * UNIT + r;
  });
  const drivers = driversOnFoot(hazards, map);
  const barriers = map && barrierIndex(map);
  const avoid = (at: ArrayLike<number>, cycle: boolean): number[] | undefined => {
    const x = at[0]!, y = at[1]!, z = at[2]!;
    if (Math.abs(y - terrainWalkY(map, x, z)) > .6 || !near(x, z, 28)) return;
    // Passing traffic has already given way to these drivers. Do not push them
    // across the street for a car approaching a different lane.
    const driver = drivers.some(w => w.at[0] === x && w.at[2] === z);
    const r = (cycle ? 1.12 : .46) * UNIT, car = inLane(x, z, r, !driver);
    if (!car) return;
    const side = Math.sign((z - car.z) * car.c - (x - car.x) * car.s) || 1;
    const ground = map && stopClearanceIndex(map);
    for (let n = 1; n <= 24; n++) for (const sign of [side, -side]) {
      const px = x - car.s * n * .25 * sign, pz = z + car.c * n * .25 * sign;
      if (inLane(px, pz, r) || waiting.some(([a, b]) => Math.hypot(a - px, b - pz) < 2 * r)) continue;
      if (ground && (ground.pointViolations(px, pz).length || ground.segmentHitsBuilding([x, z], [px, pz]))) continue;
      if (barriers && (barriers.pointBlocked(px, pz) || barriers.segmentBlocked([x, z], [px, pz]))) continue;
      waiting.push([px, pz]);
      const first = hazards[0]!.at!;
      return [px, y, pz, cycle ? at[3]! : Math.atan2(first[2]! - pz, first[0]! - px), 0];
    }
    return [];
  };
  return Object.assign(avoid, { drivers });
}
