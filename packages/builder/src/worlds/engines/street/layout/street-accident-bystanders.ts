// Waiting at the nearest free kerb keeps a person or a bicycle outside the moving line of a crash.
import { PEOPLE_SCALE } from "./city-map-levels.ts";
import type { CityMap } from "./city-map-data.ts";
import { terrainWalkY, type Point2D } from "./street-accident-clearance.ts";
import {
  clearSpot, collectAccidentObstacles, obstacleSignature, routeAroundObstacles, UNIT,
  type AccidentObstacles, type ObstacleBox, type ObstacleVehicle, type Spot,
} from "./street-accident-field.ts";

interface Exit { readonly path: readonly Spot[]; readonly length: number }
interface CachedWalk { sig: string; exit: Exit | undefined; boardKey?: string; board?: Exit }
interface CachedSweep { sig: string; legs: readonly [Exit, Exit, Exit] }

const destinations = new WeakMap<object, CachedWalk>(), sweeps = new WeakMap<object, CachedSweep>();
let cachedBystander: { readonly key: string; readonly field: AccidentObstacles } | undefined;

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

function flatbedBoxOf(car: ObstacleVehicle, vehicles: readonly ObstacleVehicle[]): ObstacleBox | undefined {
  const tow = vehicles.find(v => v.at && v.tow?.kind === "flatbed" && (car.damage?.crashId === undefined || v.id === "response/tow/" + car.damage.crashId));
  if (!tow?.at) return undefined;
  const h = tow.heading ?? 0;
  return { id: tow.id, kind: "tow", x: tow.at[0]!, z: tow.at[2]!, fx: Math.cos(h), fz: Math.sin(h), hl: 4.55 * UNIT, hw: 1.12 * UNIT };
}

/** Stop furniture needs far more room than a person. Check the actual walk against the unified
 * obstacle field (parked cars, trunks, posts, barriers, bridge parapets) and destination against walls and lanes.
 * With `edge`, for a street walled in on both sides, the free spot farthest from its middle will do. */
function wayOut(x: number, z: number, c: number, s: number, side: number, field: AccidentObstacles, edge = false): Exit | undefined {
  const { ground, barriers, bridge } = field;
  let bridgeEdge: Exit | undefined, reach = 0;
  const shifts = [0, -.7, .7, -1.5, 1.5, -3, 3, -5.5, 5.5, -9, 9];
  for (const exitSide of [side, -side]) {
    const rawDoor: Spot = [x - s * exitSide * 1.7 * UNIT, z + c * exitSide * 1.7 * UNIT];
    const doorBase = field.pointBlocked(rawDoor) ? clearSpot(rawDoor, c, s, field) : rawDoor;
    for (let n = 0; n <= (edge ? 8 : 44); n++) {
      const d = (1.75 + n * .5) * UNIT * exitSide;
      for (const shiftM of shifts) {
        const shift = shiftM * UNIT, a = x - s * d + c * shift, b = z + c * d + s * shift;
        const blocked = ground?.pointViolations(a, b) ?? [];
        if (blocked.some(k => k === "building" || k === "tram" || k === "rail" || (k === "water" && !bridge))) continue;
        if (barriers?.pointBlocked(a, b)) continue;
        const nearRoad = ground?.nearestRoad(a, b);
        if (blocked.includes("water") && (!nearRoad || nearRoad.dist > nearRoad.half + .4)) continue;
        const onRoad = blocked.includes("road") || Boolean(nearRoad && nearRoad.dist < nearRoad.half + .08);
        if (edge ? !nearRoad || nearRoad.dist < reach + .05 : onRoad && !bridge) continue;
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
        path ??= routeAroundObstacles(door, pavement, c, s, field);
        if (!path) continue;
        const len = pathLength(path);
        if (len < 1e-4) continue;
        if (!edge && !onRoad && n >= 2) return { path, length: len };
        if (edge) { bridgeEdge = { path, length: len }; reach = nearRoad!.dist; }
        else if (bridge && (!bridgeEdge || (nearRoad && nearRoad.dist >= nearRoad.half - .12))) bridgeEdge = { path, length: len };
      }
    }
  }
  return bridgeEdge;
}

function stepOut(car: ObstacleVehicle, map: CityMap | undefined, vehicles: readonly ObstacleVehicle[]) {
  const state = car.damage?.driver;
  if (!car.at || !state || state === "gone") return [];
  const deb = car.damage?.debris, pose = car.damage?.pose;
  const rx = deb && pose ? deb.at[0] + pose.x * UNIT : car.at[0]!, rz = deb && pose ? deb.at[1] + pose.z * UNIT : car.at[2]!;
  const winched = Boolean(deb && pose && deb.time >= 123 && Math.hypot(car.at[0]! - rx, car.at[2]! - rz) < 12 * UNIT);
  const h = winched ? Math.PI / 2 - pose!.heading : (car.heading ?? 0), c = Math.cos(h), s = Math.sin(h), side = car.damage?.right ? -1 : 1;
  const x = winched ? rx : car.at[0]!, z = winched ? rz : car.at[2]!, key = car.damage?.dents;
  const sig = obstacleSignature(x, z, map, vehicles);
  let entry = key ? destinations.get(key) : undefined;
  let field: AccidentObstacles | undefined;
  if (!entry || entry.sig !== sig) {
    field = collectAccidentObstacles(x, z, map, vehicles);
    entry = { sig, exit: wayOut(x, z, c, s, side, field) ?? wayOut(x, z, c, s, side, field, true) };
    if (map && key) destinations.set(key, entry);
  }
  const { exit } = entry;
  if (!exit) return [];
  const walkSpeed = 1.25 * UNIT, end = exit.path[exit.path.length - 1]!;
  if (state.board) {
    if (state.board.in <= 0) return [];
    const target: Spot = [state.board.at[0], state.board.at[1]];
    const towBox = flatbedBoxOf(car, vehicles);
    // The wreck slides from its place onto the truck meanwhile, so the walk leads round both and the gap between them.
    if (towBox) {
      const { nose, tail } = car.damage?.body ?? { nose: 2.4, tail: -2.4 }, u = (x - towBox.x) * towBox.fx + (z - towBox.z) * towBox.fz;
      const lo = Math.min(-towBox.hl, u + tail * UNIT), hi = Math.max(towBox.hl, u + nose * UNIT), mid = (lo + hi) / 2;
      Object.assign(towBox, { x: towBox.x + towBox.fx * mid, z: towBox.z + towBox.fz * mid, hl: (hi - lo) / 2 });
    }
    const bKey = `${Math.round(target[0] * 100)},${Math.round(target[1] * 100)},${towBox ? `${Math.round(towBox.x * 20)},${Math.round(towBox.z * 20)}` : ""}`;
    if (!entry.board || entry.boardKey !== bKey) {
      const bf = towBox ? collectAccidentObstacles(x, z, map, vehicles.filter(v => v.id !== car.id && v.id !== towBox.id), { includeDynamic: true, boxes: [towBox] }) : (field ??= collectAccidentObstacles(x, z, map, vehicles));
      // A wall may shut the near door of the cab: then it is the door on the other side.
      const across = towBox ? 2 * ((towBox.z - target[1]) * towBox.fx - (towBox.x - target[0]) * towBox.fz) : 0;
      const routed = routeAroundObstacles(end, target, c, s, bf, true)
        ?? (towBox && routeAroundObstacles(end, [target[0] - towBox.fz * across, target[1] + towBox.fx * across], c, s, bf, true));
      const boardPath = routed ?? (() => {
        const rev = exit.path.slice().reverse();
        const tail = routeAroundObstacles(rev[rev.length - 1]!, target, c, s, bf, true);
        return tail ? [...rev, ...tail.slice(1)] : [...rev, clearSpot(target, c, s, bf)];
      })();
      entry.boardKey = bKey;
      entry.board = { path: boardPath, length: pathLength(boardPath) };
    }
    const { path: boardPath, length: boardLen } = entry.board;
    const speed = Math.max(walkSpeed, boardLen / 18);
    const boardSec = Math.max(1.2, boardLen / speed);
    if (state.board.in < boardSec) {
      const walked = (boardSec - state.board.in) * speed;
      const sample = samplePath(boardPath, walked);
      return [{ id: state.id, mode: "walk", at: [sample.at[0], terrainWalkY(map, sample.at[0], sample.at[1]), sample.at[1]],
        heading: sample.heading, moving: true, stride: walked, left: Math.min(walked, boardLen - walked), scale: PEOPLE_SCALE }];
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
    heading, moving, stride: moving ? (goingBack ? exit.length - dist : dist) : 0, left: Math.min(dist, exit.length - dist), scale: PEOPLE_SCALE }];
}

function sweeperWalk(car: ObstacleVehicle, map: CityMap | undefined, vehicles: readonly ObstacleVehicle[]) {
  const deb = car.damage?.debris, sweep = deb?.sweep;
  if (!deb || !sweep || deb.time < sweep.start - 6.5 || deb.time >= sweep.end + 6.5) return [];
  const tow = vehicles.find(v => v.at && v.tow?.kind === "flatbed" && v.tow.sweeping && (car.damage?.crashId === undefined || v.id === "response/tow/" + car.damage.crashId));
  if (!tow?.at) return [];
  const tx = tow.at[0]!, tz = tow.at[2]!, h = tow.heading ?? 0, c = Math.cos(h), s = Math.sin(h), side = tow.tow!.right ? -1 : 1;
  const key = car.damage?.dents, sig = obstacleSignature(tx, tz, map, vehicles);
  let entry = key ? sweeps.get(key) : undefined;
  if (!entry || entry.sig !== sig) {
    const sf = collectAccidentObstacles(tx, tz, map, vehicles.filter(v => v.id !== car.id && v.id !== tow.id), {
      includeDynamic: true,
      boxes: [{ id: tow.id, kind: "tow", x: tx, z: tz, fx: c, fz: s, hl: 4.55 * UNIT, hw: 1.12 * UNIT }],
    });
    const cab = clearSpot([tx + c * 2.95 * UNIT - s * side * 1.45 * UNIT, tz + s * 2.95 * UNIT + c * side * 1.45 * UNIT], c, s, sf);
    const rear = clearSpot([tx - c * 5 * UNIT - s * side * 1.55 * UNIT, tz - s * 5 * UNIT + c * side * 1.55 * UNIT], c, s, sf);
    const from = clearSpot([deb.at[0] + sweep.from[0] * UNIT, deb.at[1] + sweep.from[1] * UNIT], c, s, sf);
    const to = clearSpot([deb.at[0] + sweep.to[0] * UNIT, deb.at[1] + sweep.to[1] * UNIT], c, s, sf);
    const leg = (a: Spot, b: Spot) => routeAroundObstacles(a, b, c, s, sf, true);
    const p1a = leg(cab, rear), p1b = leg(rear, from), p2 = leg(from, to), p3a = leg(to, rear), p3b = leg(rear, cab);
    if (!p1a || !p1b || !p2 || !p3a || !p3b) return [];
    const mk = (pts: Spot[]): Exit => ({ path: pts, length: pathLength(pts) });
    entry = { sig, legs: [mk([...p1a, ...p1b.slice(1)]), mk(p2), mk([...p3a, ...p3b.slice(1)])] };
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

export const driversOnFoot = (vehicles: readonly ObstacleVehicle[], map?: CityMap, extra?: readonly ObstacleVehicle[]) => {
  const all = extra?.length ? [...vehicles, ...extra] : vehicles;
  return aroundOthers(vehicles.flatMap(v => [...stepOut(v, map, all), ...sweeperWalk(v, map, all)]));
};

/** Who walks past somebody who stands in the way swings out for a few steps, away from that person. `left`: how far both ends of the way are. */
export function aroundOthers<W extends { readonly at: number[]; readonly heading: number; readonly moving: boolean; readonly left?: number }>(people: W[]): W[] {
  const room = .6 * UNIT, reach = 1.5 * UNIT, standing = people.filter(p => !p.moving);
  return people.map(p => {
    if (!p.moving) return p;
    const c = Math.cos(p.heading), s = Math.sin(p.heading);
    let shift = 0;
    for (const { at } of standing) {
      const dx = at[0]! - p.at[0]!, dz = at[2]! - p.at[2]!, along = dx * c + dz * s, across = dz * c - dx * s;
      if (Math.abs(along) < reach && Math.abs(across) < room) shift -= (across < 0 ? -1 : 1) * (room - Math.abs(across)) * Math.cos(along / reach * Math.PI / 2) ** 2;
    }
    shift *= Math.min(1, (p.left ?? UNIT) / UNIT);
    return shift ? { ...p, at: [p.at[0]! - s * shift, p.at[1]!, p.at[2]! + c * shift] } : p;
  });
}

export function bystanders(vehicles: readonly ObstacleVehicle[], map?: CityMap) {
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
  let field: AccidentObstacles | undefined;
  const avoid = (at: ArrayLike<number>, cycle: boolean): number[] | undefined => {
    const x = at[0]!, y = at[1]!, z = at[2]!;
    if (Math.abs(y - terrainWalkY(map, x, z)) > .6 || !near(x, z, 28)) return;
    // Passing traffic has already given way to these drivers. Do not push them across the street.
    const driver = drivers.some(w => w.at[0] === x && w.at[2] === z);
    const r = (cycle ? 1.12 : .46) * UNIT, car = inLane(x, z, r, !driver);
    if (!car) return;
    const side = Math.sign((z - car.z) * car.c - (x - car.x) * car.s) || 1;
    if (!field) {
      const bKey = `${map?.city ?? ""}|${Math.round(firstAt[0]! * 4)},${Math.round(firstAt[2]! * 4)}|${obstacleSignature(firstAt[0]!, firstAt[2]!, map, vehicles)}`;
      field = cachedBystander?.key === bKey ? cachedBystander.field : (cachedBystander = { key: bKey, field: collectAccidentObstacles(firstAt[0]!, firstAt[2]!, map, vehicles) }).field;
    }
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
