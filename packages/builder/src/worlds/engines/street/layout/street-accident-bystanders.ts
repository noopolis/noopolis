// Waiting at the nearest free kerb keeps a person or a bicycle outside the moving line of a crash.
import { CITY_UNIT } from "@noopolis/model";
import { renderLook } from "../../../core/index.ts";
import type { CrashAppearance } from "../../../shared/layout/index.ts";
import { PEOPLE_SCALE } from "./city-map-levels.ts";
import { projectOnSegment } from "./city-map-plane.ts";
import type { CityMap } from "./city-map-data.ts";
import { PARKED_CARS, type SurveyObjectKind } from "./city-map-survey.ts";
import { streetIndex, streetTile, streetTileCount } from "./city-street-tiles.ts";
import { surveyAt, surveyChanges } from "./city-survey-tiles.ts";
import { carAxes } from "./street-car-geometry.ts";
import { stopClearanceIndex } from "./city-stop-clearance.ts";
import { barrierIndex, terrainWalkY, type BarrierIndex, type Point2D } from "./street-accident-clearance.ts";

interface Vehicle {
  readonly id?: string | undefined;
  readonly at?: ArrayLike<number> | undefined;
  readonly mode?: string | undefined;
  readonly heading?: number | undefined;
  readonly parked?: boolean | undefined;
  readonly damage?: Partial<Pick<CrashAppearance, "crashId" | "driver" | "right" | "dents" | "pose" | "debris">> | undefined;
  readonly tow?: { readonly kind?: string; readonly right?: boolean; readonly sweeping?: boolean } | undefined;
  readonly response?: unknown;
  readonly waiting?: unknown;
  readonly moving?: boolean | undefined;
}

type Spot = [number, number];
interface CarBox { readonly x: number; readonly z: number; readonly fx: number; readonly fz: number; readonly hl: number; readonly hw: number }
interface CircleObs { readonly x: number; readonly z: number; readonly r: number }
interface Exit { readonly path: readonly Spot[]; readonly length: number }
interface CachedWalk { sig: string; exit: Exit; boardKey?: string; board?: Exit }
interface CachedSweep { sig: string; legs: readonly [Exit, Exit, Exit] }

const UNIT = 1 / CITY_UNIT;
const BODY_M = .28, BODY = BODY_M * UNIT;
const FURNITURE_M: Readonly<Record<string, number>> = { lamp: .15, signals: .15, bollard: .15, bin: .35, bench: .8, "bike-rack": .95 };
const SURVEY_M: Partial<Record<SurveyObjectKind, number>> = {
  bollard: .15, "bollard-chain": .2, mast: .15, signal: .15, sign: .1, column: .7, rack: .95, bench: .8, bin: .35, cabinet: .5,
  "lamp-top": .15, "lamp-arm": .15, "lamp-side": .15, "lamp-double": .15, stop: .2, shelter: 1.7, table: .95, menu: .35,
};
const STREET_FURN_M: Readonly<Record<string, number>> = {
  "street-lamp": .15, "street-bollard": .15, "street-bench": .8, "street-bin": .35, "street-bike-rack": .95,
  "quay-bench": .8, "quay-bench-teak": .8, "quay-charger": .35, "quay-parking-machine": .35, "quay-lantern": .15,
};
const destinations = new WeakMap<object, CachedWalk>(), sweeps = new WeakMap<object, CachedSweep>();

const streetCarDims = (kind: string): readonly [number, number] => kind.startsWith("van-") ? [5.30, 2.02] : [4.85, 1.92];
const vehicleDims = (mode?: string): readonly [number, number] =>
  mode === "bus" ? [12.0, 2.55] : mode === "tram" ? [18.0, 2.45] : mode === "van" ? [5.93, 2.02] : [4.80, 1.90];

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

function pointHitsCar(p: Spot, box: CarBox, pad: number): boolean {
  const dx = p[0] - box.x, dz = p[1] - box.z;
  return Math.abs(dx * box.fx + dz * box.fz) < box.hl + pad && Math.abs(-dx * box.fz + dz * box.fx) < box.hw + pad;
}

function segHitsCar(a: Spot, b: Spot, box: CarBox, pad: number): boolean {
  const hl = box.hl + pad, hw = box.hw + pad;
  const u0 = (a[0] - box.x) * box.fx + (a[1] - box.z) * box.fz;
  const v0 = -(a[0] - box.x) * box.fz + (a[1] - box.z) * box.fx;
  const u1 = (b[0] - box.x) * box.fx + (b[1] - box.z) * box.fz;
  const v1 = -(b[0] - box.x) * box.fz + (b[1] - box.z) * box.fx;
  let t0 = 0, t1 = 1;
  for (const [p0, dp, h] of [[u0, u1 - u0, hl], [v0, v1 - v0, hw]] as const) {
    if (Math.abs(dp) < 1e-9) { if (Math.abs(p0) > h) return false; continue; }
    let lo = (-h - p0) / dp, hi = (h - p0) / dp;
    if (lo > hi) { const tmp = lo; lo = hi; hi = tmp; }
    t0 = Math.max(t0, lo); t1 = Math.min(t1, hi);
    if (t0 > t1) return false;
  }
  return true;
}

interface WalkField {
  readonly ground: ReturnType<typeof stopClearanceIndex> | undefined;
  readonly barriers: BarrierIndex | undefined;
  readonly cars: readonly CarBox[];
  readonly poles: readonly CircleObs[];
  readonly bridge: boolean;
  pointBlocked(p: Spot, ignoreCars?: ReadonlySet<CarBox>, ignorePoles?: ReadonlySet<CircleObs>): boolean;
  segBlocked(a: Spot, b: Spot, ignoreCars?: ReadonlySet<CarBox>, ignorePoles?: ReadonlySet<CircleObs>): boolean;
}

function walkSignature(x: number, z: number, map: CityMap | undefined, vehicles: readonly Vehicle[]): string {
  let parts = map ? `${streetTileCount(map.city)}:${surveyChanges()}` : "0:0";
  const y0 = terrainWalkY(map, x, z);
  for (const v of vehicles) {
    if (!v.parked || !v.at || v.mode === "walk" || v.mode === "cart" || v.mode === "signal") continue;
    if (Math.abs(v.at[0]! - x) > 18 || Math.abs(v.at[2]! - z) > 18 || Math.abs(v.at[1]! - y0) > 1.2) continue;
    parts += `|${Math.round(v.at[0]! * 20)},${Math.round(v.at[2]! * 20)}`;
  }
  return parts;
}

function localField(x: number, z: number, map: CityMap | undefined, vehicles: readonly Vehicle[], extraCars?: readonly CarBox[]): WalkField {
  const ground = map && stopClearanceIndex(map), barriers: BarrierIndex | undefined = map && barrierIndex(map);
  const cars: CarBox[] = extraCars ? [...extraCars] : [], poles: CircleObs[] = [], y0 = terrainWalkY(map, x, z);

  if (ground) for (const t of ground.localObstacles([x, z], 14).trees) poles.push({ x: t[0]!, z: t[1]!, r: (.30 + BODY_M) * UNIT });
  if (map) {
    for (const { kind, at } of map.furniture) if (kind !== "crossing" && Math.abs(at[0] - x) < 14 && Math.abs(at[1] - z) < 14)
      poles.push({ x: at[0], z: at[1], r: ((FURNITURE_M[kind] ?? .20) + BODY_M) * UNIT });
    const idx = streetIndex(map.city);
    if (idx) {
      const col = Math.floor((x - idx.origin[0]) / idx.tileSize), row = Math.floor((z - idx.origin[1]) / idx.tileSize);
      for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) {
        const tile = streetTile(map.city, col + dc, row + dr);
        if (!tile) continue;
        for (const c of tile.cars) if (Math.abs(c.at[0] - x) <= 18 && Math.abs(c.at[1] - z) <= 18) {
          const { fx, fz } = carAxes(c.yaw), [l, w] = streetCarDims(c.kind);
          cars.push({ x: c.at[0], z: c.at[1], fx, fz, hl: l * .5 * UNIT, hw: w * .5 * UNIT });
        }
        for (const f of tile.furniture) {
          const rad = STREET_FURN_M[f.kind];
          if (rad && Math.abs(f.at[0] - x) < 14 && Math.abs(f.at[1] - z) < 14) poles.push({ x: f.at[0], z: f.at[1], r: (rad + BODY_M) * UNIT });
        }
      }
    }
    if (renderLook() === "detailed") {
      const seen = new Set<object>();
      for (const ox of [-14, 0, 14]) for (const oz of [-14, 0, 14]) {
        const tile = surveyAt(map.city, x + ox, z + oz);
        if (!tile || seen.has(tile)) continue;
        seen.add(tile);
        for (const o of tile.objects) if (Math.abs(o.at[0] - x) <= 18 && Math.abs(o.at[1] - z) <= 18) {
          if (o.kind === "car") {
            const spec = PARKED_CARS[o.detail % 8] ?? PARKED_CARS[0];
            cars.push({ x: o.at[0], z: o.at[1], fx: Math.cos(o.yaw), fz: Math.sin(o.yaw), hl: spec.length * .5 * UNIT, hw: (spec.model === "van" ? 2.04 : 1.90) * .5 * UNIT });
          } else if (SURVEY_M[o.kind]) poles.push({ x: o.at[0], z: o.at[1], r: (SURVEY_M[o.kind]! + BODY_M) * UNIT });
        }
      }
    }
  }
  for (const v of vehicles) {
    if (!v.parked || !v.at || v.mode === "walk" || v.mode === "cart" || v.mode === "signal") continue;
    if (Math.abs(v.at[0]! - x) > 18 || Math.abs(v.at[2]! - z) > 18 || Math.abs(v.at[1]! - y0) > 1.2) continue;
    const h = v.heading ?? 0, [l, w] = vehicleDims(v.mode);
    cars.push({ x: v.at[0]!, z: v.at[2]!, fx: Math.cos(h), fz: Math.sin(h), hl: l * .5 * UNIT, hw: w * .5 * UNIT });
  }
  const bridge = Boolean(ground?.inWater(x, z, .2));
  const pointBlocked = (p: Spot, ignoreCars?: ReadonlySet<CarBox>, ignorePoles?: ReadonlySet<CircleObs>): boolean =>
    Boolean(ground?.inGroundBuilding(p[0], p[1])) || (!bridge && Boolean(ground?.inWater(p[0], p[1], .15))) || Boolean(barriers?.pointBlocked(p[0], p[1]))
    || cars.some(c => !ignoreCars?.has(c) && pointHitsCar(p, c, BODY)) || poles.some(o => !ignorePoles?.has(o) && (p[0] - o.x) ** 2 + (p[1] - o.z) ** 2 < o.r * o.r);
  const segBlocked = (a: Spot, b: Spot, ignoreCars?: ReadonlySet<CarBox>, ignorePoles?: ReadonlySet<CircleObs>): boolean =>
    Boolean(ground?.segmentHitsBuilding(a, b)) || Boolean(barriers?.segmentBlocked(a, b))
    || cars.some(c => !ignoreCars?.has(c) && segHitsCar(a, b, c, BODY)) || poles.some(o => !ignorePoles?.has(o) && projectOnSegment([o.x, o.z], a, b).distance < o.r);
  return { ground, barriers, cars, poles, bridge, pointBlocked, segBlocked };
}

function clearTarget(to: Spot, c: number, s: number, field: WalkField): Spot {
  if (!field.pointBlocked(to)) return to;
  for (const rM of [.4, .8, 1.3, 1.9, 2.6]) for (const [al, ac] of [[0, -1], [0, 1], [1, 0], [-1, 0], [1, -1], [-1, -1], [1, 1], [-1, 1]] as const) {
    const cand: Spot = [to[0] + (c * al - s * ac) * rM * UNIT, to[1] + (s * al + c * ac) * rM * UNIT];
    if (!field.pointBlocked(cand)) return cand;
  }
  return to;
}

/** Shortest collision-free polyline around parked cars, poles, trees, barriers, and buildings. */
function routeAround(from: Spot, rawTo: Spot, c: number, s: number, field: WalkField, adjustTo = false): Spot[] | undefined {
  const to = adjustTo ? clearTarget(rawTo, c, s, field) : rawTo;
  if (field.pointBlocked(to)) return undefined;
  const ignoreFromCars = new Set(field.cars.filter(b => pointHitsCar(from, b, BODY)));
  const ignoreFromPoles = new Set(field.poles.filter(o => (from[0] - o.x) ** 2 + (from[1] - o.z) ** 2 < o.r * o.r));
  const ic = ignoreFromCars.size ? ignoreFromCars : undefined, ip = ignoreFromPoles.size ? ignoreFromPoles : undefined;
  if (!field.segBlocked(from, to, ic, ip)) return [from, to];
  const minX = Math.min(from[0], to[0]) - 6 * UNIT, maxX = Math.max(from[0], to[0]) + 6 * UNIT;
  const minZ = Math.min(from[1], to[1]) - 6 * UNIT, maxZ = Math.max(from[1], to[1]) + 6 * UNIT;
  const nodes: Spot[] = [from, to], push = (p: Spot) => { if (!field.pointBlocked(p)) nodes.push(p); }, pad = BODY + .08 * UNIT;
  for (const b of field.cars) {
    if (b.x < minX - 4 || b.x > maxX + 4 || b.z < minZ - 4 || b.z > maxZ + 4) continue;
    const pl = b.hl + pad, pw = b.hw + pad, rx = -b.fz, rz = b.fx;
    for (const sl of [-1, 0, 1]) for (const sw of [-1, 0, 1]) if (sl || sw) push([b.x + b.fx * sl * pl + rx * sw * pw, b.z + b.fz * sl * pl + rz * sw * pw]);
  }
  for (const o of field.poles) {
    if (o.x < minX || o.x > maxX || o.z < minZ || o.z > maxZ) continue;
    const r = o.r + .12 * UNIT;
    push([o.x + r, o.z]); push([o.x - r, o.z]); push([o.x, o.z + r]); push([o.x, o.z - r]);
  }
  const dx = to[0] - from[0], dz = to[1] - from[1], along = dx * c + dz * s, across = -dx * s + dz * c;
  push([from[0] + c * along, from[1] + s * along]); push([from[0] - s * across, from[1] + c * across]);
  const n = nodes.length, dist = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), done = new Uint8Array(n);
  dist[0] = 0;
  for (let step = 0; step < n; step++) {
    let u = -1, best = Infinity;
    for (let i = 0; i < n; i++) if (!done[i] && dist[i]! < best) { best = dist[i]!; u = i; }
    if (u < 0 || u === 1) break;
    done[u] = 1;
    const pu = nodes[u]!;
    for (let v = 0; v < n; v++) {
      if (done[v]) continue;
      const pv = nodes[v]!, edge = Math.hypot(pv[0] - pu[0], pv[1] - pu[1]);
      if (dist[u]! + edge >= dist[v]! || edge > 30 * UNIT || field.segBlocked(pu, pv, u === 0 ? ic : undefined, u === 0 ? ip : undefined)) continue;
      dist[v] = dist[u]! + edge; prev[v] = u;
    }
  }
  if (prev[1]! < 0) return undefined;
  const out: Spot[] = [];
  for (let cur = 1; cur >= 0; cur = prev[cur]!) out.push(nodes[cur]!);
  return out.reverse();
}

/** Stop furniture needs far more room than a person. Check the actual walk against parked cars,
 * trunks, posts, barriers and bridge parapets, and the destination against walls, lanes and tracks. */
function wayOut(x: number, z: number, c: number, s: number, side: number, field: WalkField): Exit | undefined {
  const { ground, barriers, bridge } = field;
  let bridgeEdge: Exit | undefined;
  const shifts = [0, -.7, .7, -1.5, 1.5, -3, 3, -5.5, 5.5, -9, 9];
  for (const exitSide of [side, -side]) {
    const rawDoor: Spot = [x - s * exitSide * 1.7 * UNIT, z + c * exitSide * 1.7 * UNIT];
    const doorBase = field.pointBlocked(rawDoor) ? clearTarget(rawDoor, c, s, field) : rawDoor;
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
        if (field.pointBlocked(pavement)) continue;
        const doorCand: Spot = [doorBase[0] + c * (Math.abs(shiftM) <= 1.5 ? shift * .5 : 0),
          doorBase[1] + s * (Math.abs(shiftM) <= 1.5 ? shift * .5 : 0)];
        const door = field.pointBlocked(doorCand) ? doorBase : doorCand;
        let path: Spot[] | undefined;
        if (!field.segBlocked(door, pavement)) path = [door, pavement];
        else if (Math.abs(shiftM) > .2) {
          const mid: Spot = [doorBase[0] + c * shift, doorBase[1] + s * shift];
          if (!field.pointBlocked(mid) && !field.segBlocked(doorBase, mid) && !field.segBlocked(mid, pavement)) path = [doorBase, mid, pavement];
        }
        path ??= routeAround(door, pavement, c, s, field);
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

function stepOut(car: Vehicle, map: CityMap | undefined, vehicles: readonly Vehicle[]) {
  const state = car.damage?.driver;
  if (!car.at || !state || state === "gone") return [];
  const deb = car.damage?.debris, pose = car.damage?.pose;
  const rx = deb && pose ? deb.at[0] + pose.x * UNIT : car.at[0]!, rz = deb && pose ? deb.at[1] + pose.z * UNIT : car.at[2]!;
  const winched = Boolean(deb && pose && deb.time >= 123 && Math.hypot(car.at[0]! - rx, car.at[2]! - rz) < 12 * UNIT);
  const h = winched ? Math.PI / 2 - pose!.heading : (car.heading ?? 0), c = Math.cos(h), s = Math.sin(h), side = car.damage?.right ? -1 : 1;
  const x = winched ? rx : car.at[0]!, z = winched ? rz : car.at[2]!, key = car.damage?.dents;
  const sig = walkSignature(x, z, map, vehicles);
  let entry = key ? destinations.get(key) : undefined;
  let field: WalkField | undefined;
  if (!entry || entry.sig !== sig) {
    field = localField(x, z, map, vehicles);
    const exit = wayOut(x, z, c, s, side, field);
    if (!exit) return [];
    entry = { sig, exit };
    if (map && key) destinations.set(key, entry);
  }
  const { exit } = entry;
  const walkSpeed = 1.25 * UNIT, end = exit.path[exit.path.length - 1]!;
  if (state.board) {
    if (state.board.in <= 0) return [];
    const target: Spot = [state.board.at[0], state.board.at[1]];
    const bKey = `${Math.round(target[0] * 100)},${Math.round(target[1] * 100)}`;
    if (!entry.board || entry.boardKey !== bKey) {
      field ??= localField(x, z, map, vehicles);
      const routed = routeAround(end, target, c, s, field, true);
      const boardPath = routed ?? (() => {
        const rev = exit.path.slice().reverse();
        const tail = routeAround(rev[rev.length - 1]!, target, c, s, field, true);
        return tail ? [...rev, ...tail.slice(1)] : [...rev, clearTarget(target, c, s, field)];
      })();
      entry.boardKey = bKey;
      entry.board = { path: boardPath, length: pathLength(boardPath) };
    }
    const { path: boardPath, length: boardLen } = entry.board;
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
  const heading = moving ? sample.heading + (goingBack ? Math.PI : 0) : Math.atan2(car.at[2]! - end[1], car.at[0]! - end[0]);
  return [{ id: state.id, mode: "walk", at: [sample.at[0], terrainWalkY(map, sample.at[0], sample.at[1]), sample.at[1]],
    heading, moving, stride: moving ? (goingBack ? exit.length - dist : dist) : 0, scale: PEOPLE_SCALE }];
}

function sweeperWalk(car: Vehicle, map: CityMap | undefined, vehicles: readonly Vehicle[]) {
  const deb = car.damage?.debris, sweep = deb?.sweep;
  if (!deb || !sweep || deb.time < sweep.start - 6.5 || deb.time >= sweep.end + 6.5) return [];
  const tow = vehicles.find(v => v.at && v.tow?.kind === "flatbed" && v.tow.sweeping && (car.damage?.crashId === undefined || v.id === "response/tow/" + car.damage.crashId));
  if (!tow?.at) return [];
  const tx = tow.at[0]!, tz = tow.at[2]!, h = tow.heading ?? 0, c = Math.cos(h), s = Math.sin(h), side = tow.tow!.right ? -1 : 1;
  const key = car.damage?.dents, sig = walkSignature(tx, tz, map, vehicles);
  let entry = key ? sweeps.get(key) : undefined;
  if (!entry || entry.sig !== sig) {
    const sf = localField(tx, tz, map, vehicles, [{ x: tx, z: tz, fx: c, fz: s, hl: 4.55 * UNIT, hw: 1.12 * UNIT }]);
    const cab = clearTarget([tx + c * 2.95 * UNIT - s * side * 1.45 * UNIT, tz + s * 2.95 * UNIT + c * side * 1.45 * UNIT], c, s, sf);
    const rear = clearTarget([tx - c * 5 * UNIT - s * side * 1.55 * UNIT, tz - s * 5 * UNIT + c * side * 1.55 * UNIT], c, s, sf);
    const from = clearTarget([deb.at[0] + sweep.from[0] * UNIT, deb.at[1] + sweep.from[1] * UNIT], c, s, sf);
    const to = clearTarget([deb.at[0] + sweep.to[0] * UNIT, deb.at[1] + sweep.to[1] * UNIT], c, s, sf);
    const leg = (a: Spot, b: Spot) => routeAround(a, b, c, s, sf, true) ?? [a, b];
    const mk = (pts: Spot[]): Exit => ({ path: pts, length: pathLength(pts) });
    const l1 = [...leg(cab, rear), ...leg(rear, from).slice(1)], l2 = leg(from, to), l3 = [...leg(to, rear), ...leg(rear, cab).slice(1)];
    entry = { sig, legs: [mk(l1), mk(l2), mk(l3)] };
    if (map && key) sweeps.set(key, entry);
  }
  const [l1, l2, l3] = entry.legs, t = deb.time;
  const [ex, frac, base] = t < sweep.start ? [l1, (t - (sweep.start - 6.5)) / 6.5, 0]
    : t < sweep.end ? [l2, (t - sweep.start) / Math.max(.1, sweep.end - sweep.start), l1.length]
    : [l3, (t - sweep.end) / 6.5, l1.length + l2.length];
  const dist = Math.max(0, Math.min(1, frac)) * ex.length, sample = samplePath(ex.path, dist);
  return [{ id: (tow.id ?? "response/tow") + "/driver", mode: "walk", at: [sample.at[0], terrainWalkY(map, sample.at[0], sample.at[1]), sample.at[1]],
    heading: sample.heading, moving: true, stride: base + dist, scale: PEOPLE_SCALE }];
}

export const driversOnFoot = (vehicles: readonly Vehicle[], map?: CityMap) => vehicles.flatMap(v => [...stepOut(v, map, vehicles), ...sweeperWalk(v, map, vehicles)]);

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
  const drivers = driversOnFoot(vehicles, map);
  const firstAt = hazards[0]!.at!;
  let field: WalkField | undefined;
  const avoid = (at: ArrayLike<number>, cycle: boolean): number[] | undefined => {
    const x = at[0]!, y = at[1]!, z = at[2]!;
    if (Math.abs(y - terrainWalkY(map, x, z)) > .6 || !near(x, z, 28)) return;
    // Passing traffic has already given way to these drivers. Do not push them
    // across the street for a car approaching a different lane.
    const driver = drivers.some(w => w.at[0] === x && w.at[2] === z);
    const r = (cycle ? 1.12 : .46) * UNIT, car = inLane(x, z, r, !driver);
    if (!car) return;
    const side = Math.sign((z - car.z) * car.c - (x - car.x) * car.s) || 1;
    field ??= localField(firstAt[0]!, firstAt[2]!, map, vehicles);
    for (let n = 1; n <= 24; n++) for (const sign of [side, -side]) {
      const px = x - car.s * n * .25 * sign, pz = z + car.c * n * .25 * sign;
      if (inLane(px, pz, r) || waiting.some(([a, b]) => Math.hypot(a - px, b - pz) < 2 * r)) continue;
      if (field.ground && (field.ground.pointViolations(px, pz).length || field.ground.segmentHitsBuilding([x, z], [px, pz]))) continue;
      if (field.pointBlocked([px, pz]) || field.segBlocked([x, z], [px, pz])) continue;
      waiting.push([px, pz]);
      return [px, y, pz, cycle ? at[3]! : Math.atan2(firstAt[2]! - pz, firstAt[0]! - px), 0];
    }
    return [];
  };
  return Object.assign(avoid, { drivers, near: (x: number, z: number) => near(x, z, 12) });
}
