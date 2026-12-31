// Seamless RoadDrivers handoff for departing police, tow trucks (+ loaded wreck), damaged Car 1,
// and released accident queues: zero jump on release/reopening and zero mid-road vanish.
import { CITY_UNIT } from "@noopolis/model";
import type { CityMap } from "./city-map-data.ts";
import { SIM_STEP, type Drive, type RoadDrivers } from "./street-car-following.ts";
import { routeEndFade } from "./street-flow-slots.ts";
import { keepClear } from "./street-keep-clear.ts";
import { redAhead, type RoadSignalTiming } from "./street-signal-queue.ts";
import { terrainRoadY } from "./street-accident-clearance.ts";
import { parkedClearNudge } from "./street-accident-field.ts";
import { sampleRoadRoute, type RoadDriveSide, type ViewRoadRoute } from "./street-traffic-routes.ts";
import type { RoadTrafficPose, ViewRoadTraffic } from "./street-traffic-types.ts";
import { metres, roadVehicleSize, VEHICLE_SIZES, type CrashAppearance, type RecoveryGear } from "../../../shared/layout/index.ts";

const U = CITY_UNIT;

export interface DepartUnitSpec {
  readonly id: string;
  readonly kind: "police" | "tow" | "car1";
  readonly routeIndex: number;
  readonly startDist: number;
  /** How far the clock says it has driven since it set off. */
  readonly gone: number;
  readonly mode: string;
  readonly scale: number;
  readonly paceMps: number;
  readonly lengthM: number;
  readonly widthM: number;
  readonly response?: RoadTrafficPose["response"];
  readonly driver?: string;
  readonly riderCount?: number;
  readonly railSeats?: readonly (string | null)[];
  readonly tow?: RecoveryGear;
  readonly damage?: CrashAppearance;
  /** How far beside its lane, and turned from it, the vehicle stands when it sets off. */
  readonly offset?: readonly [x: number, z: number, heading: number];
  readonly cargo?: { readonly id: string; readonly mode: string; readonly scale: number; readonly damage: CrashAppearance };
}

export interface QueueHandoffSpec {
  readonly id: string;
  readonly routeIndex: number;
  readonly dist: number;
  readonly place: number;
  readonly mode: "car" | "van" | "taxi";
  readonly pace: number;
  readonly scale: number;
}

interface ActiveDepart {
  readonly spec: DepartUnitSpec;
  readonly route: ViewRoadRoute;
  readonly pace: number;
  readonly long: number;
  readonly wide: number;
  readonly at: (d: number) => [number, number, number, number];
  lastDist: number;
  beside: number;
  seenAt: number;
  /** The way aside at a crossing as it is shown, and where and when that was. */
  swerve: number;
  shownAt: number;
  shownSec: number;
  done: boolean;
}

interface DepartState {
  readonly units: Map<string, ActiveDepart>;
  readonly handedQueue: Set<string>;
  readonly finished: Set<string>;
  lastTick: number;
}

const departByDrivers = new WeakMap<RoadDrivers, DepartState>();

function stateOf(drivers: RoadDrivers): DepartState {
  let state = departByDrivers.get(drivers);
  if (!state) {
    state = { units: new Map(), handedQueue: new Set(), finished: new Set(), lastTick: -Infinity };
    departByDrivers.set(drivers, state);
  }
  return state;
}

export function resetAccidentDepart(drivers: RoadDrivers): void {
  const state = departByDrivers.get(drivers);
  if (!state) return;
  state.units.clear();
  state.handedQueue.clear();
  state.finished.clear();
  state.lastTick = -Infinity;
}

export function hasActiveDepart(drivers: RoadDrivers | undefined): boolean {
  const state = drivers && departByDrivers.get(drivers);
  return Boolean(state && state.units.size > 0);
}

export function isDepartOwned(drivers: RoadDrivers | undefined, id: string): boolean {
  const state = drivers && departByDrivers.get(drivers);
  if (!state) return false;
  if (state.units.has(id) || state.handedQueue.has(id) || state.finished.has(id)) return true;
  for (const u of state.units.values()) if (u.spec.cargo?.id === id) return true;
  return false;
}

export function collectDepartReserved(drivers: RoadDrivers | undefined, out: Set<string>): void {
  const state = drivers && departByDrivers.get(drivers);
  if (!state) return;
  for (const u of state.units.values()) {
    if (u.done) continue;
    out.add(u.spec.id);
    if (u.spec.cargo) out.add(u.spec.cargo.id);
  }
}

function hideFlowCar(
  drivers: RoadDrivers, id: string, route: ViewRoadRoute, driveSide: RoadDriveSide, scale: number, tickSeconds: number,
): void {
  const mode = id.split("/")[1] ?? "car";
  const dm = metres(1) * scale, size = roadVehicleSize(mode);
  const at = (d: number) => sampleRoadRoute(route, d, driveSide, scale);
  drivers.drop(id);
  drivers.enter({
    id, place: 0, length: route.length, pace: 5.24 * scale, long: size.length * dm, wide: size.width * dm,
    metre: dm, tickSeconds, open: route.open ?? true, at, red: () => Infinity,
  }, 0, true);
}

/** How far each vehicle may go before a light or a crossing it cannot clear. */
const stopping = (drivers: RoadDrivers, view: ViewRoadTraffic, signals: readonly RoadSignalTiming[], roadTick: number, tickSeconds: number, scale: number) =>
  (route: ViewRoadRoute, long: number, at: ActiveDepart["at"]) => (d: number, speed: number): number => Math.min(
    redAhead(route, signals, d, roadTick, scale, speed),
    redAhead(route, signals, d, Math.max(0, roadTick - SIM_STEP + 1e-4), scale, speed),
    keepClear(drivers, route, view.routes, d, long, at, metres(1) * scale, scale, tickSeconds),
  );

/** Enters newly released queue cars and departing police/tow/car1 into RoadDrivers at exact stopped positions. */
export function enterAccidentDepart(
  drivers: RoadDrivers,
  view: ViewRoadTraffic,
  signals: readonly RoadSignalTiming[],
  roadTick: number,
  tickSeconds: number,
  scale: number,
  units: readonly DepartUnitSpec[],
  queues: readonly QueueHandoffSpec[],
  reserved: Set<string>,
  firstStep: boolean,
): void {
  const state = stateOf(drivers);
  if (firstStep && roadTick <= state.lastTick + 1e-6) resetAccidentDepart(drivers);
  const jumped = state.lastTick === -Infinity;
  state.lastTick = roadTick;
  const dm = metres(1) * scale, stops = stopping(drivers, view, signals, roadTick, tickSeconds, scale);

  for (const q of queues) {
    if (state.handedQueue.has(q.id)) { reserved.delete(q.id); continue; }
    const route = view.routes[q.routeIndex];
    if (!route) continue;
    const size = VEHICLE_SIZES[q.mode === "car" ? "sedan" : q.mode];
    const open = route.open ?? true;
    const at = (d: number) => sampleRoadRoute(route, d, view.driveSide, scale);
    const red = stops(route, size.length * dm, at);
    const drive: Drive = {
      id: q.id, place: q.place, length: route.length, pace: q.pace, routeIdx: q.routeIndex,
      long: size.length * dm, wide: size.width * dm, metre: dm, tickSeconds, open, at, red,
    };
    const dist = Math.max(0, Math.min(route.length - 0.1, q.dist)), spot = at(dist);
    if (drivers.has(q.id)) drivers.drop(q.id);
    drivers.hideOverlapping(spot[0], spot[2], spot[3], size.length * dm, size.width * dm, 0.1 * dm);
    drivers.enter(drive, dist, false, 0, true);
    state.handedQueue.add(q.id);
    reserved.delete(q.id);
  }

  for (const spec of units) {
    if (state.units.has(spec.id) || state.finished.has(spec.id)) continue;
    const route = view.routes[spec.routeIndex];
    if (!route || spec.startDist < 0 || spec.startDist >= route.length - 0.5) continue;
    // After a jump of the clock a vehicle is already on its way, or gone.
    const begin = jumped ? spec.startDist + spec.gone : spec.startDist;
    if (begin >= route.length - 0.5) {
      for (const id of [spec.id, spec.cargo?.id]) if (id) { drivers.drop(id); state.finished.add(id); }
      continue;
    }
    const at = (d: number) => sampleRoadRoute(route, d, view.driveSide, scale);
    const pace = (spec.paceMps / 8.8) * 5.24 * scale;
    const long = spec.lengthM * dm, wide = spec.widthM * dm;
    const red = stops(route, long, at);
    const drive: Drive = { id: spec.id, place: begin, length: route.length, pace, routeIdx: spec.routeIndex, long, wide, metre: dm, tickSeconds, open: true, at, red };
    // At high fast-forward (60x), sim seconds outpace roadTick; clear an earlier car1 if tow would spawn on top of it.
    if (spec.kind === "tow") {
      for (const [uid, u] of state.units) {
        if (u.spec.kind !== "car1" || u.spec.routeIndex !== spec.routeIndex) continue;
        if (Math.abs(u.lastDist - begin) < (u.long + long) * 0.75) {
          u.done = true; drivers.drop(uid); state.finished.add(uid);
          hideFlowCar(drivers, uid, u.route, view.driveSide, scale, tickSeconds);
          state.units.delete(uid);
        }
      }
    }
    const spot = at(begin);
    if (drivers.has(spec.id)) drivers.drop(spec.id);
    drivers.hideOverlapping(spot[0], spot[2], spot[3], long, wide, 0.1 * dm);
    drivers.enter(drive, begin, false, 0, true);
    state.units.set(spec.id, { spec, route, pace, long, wide, at, lastDist: begin, beside: 0, seenAt: begin, swerve: 0, shownAt: begin, shownSec: Infinity, done: false });
  }
}

/** The speed a vehicle may have here to take the bends ahead at a real pace, scene units a tick. */
function bendPace(unit: ActiveDepart, dm: number, tickSeconds: number): number {
  let slow = Infinity, before = unit.at(unit.lastDist)[3];
  for (let m = 2; m <= 24; m += 2) {
    const h = unit.at(Math.min(unit.route.length - .1, unit.lastDist + m * dm))[3], turn = Math.abs(Math.atan2(Math.sin(h - before), Math.cos(h - before)));
    if (turn > .02) slow = Math.min(slow, Math.sqrt(Math.max(1.8, 1.8 / turn) ** 2 + 5 * Math.max(0, m - 4)));
    before = h;
  }
  return Math.min(unit.pace, slow * dm * tickSeconds);
}

/** Advances active departing units in RoadDrivers after buses and cyclists are registered. */
export function advanceAccidentDepart(
  drivers: RoadDrivers,
  view: ViewRoadTraffic,
  signals: readonly RoadSignalTiming[],
  roadTick: number,
  tickSeconds: number,
  scale: number,
): void {
  const state = stateOf(drivers);
  const dm = metres(1) * scale, stops = stopping(drivers, view, signals, roadTick, tickSeconds, scale);
  for (const [id, unit] of state.units) {
    if (unit.done) continue;
    const red = stops(unit.route, unit.long, unit.at);
    const pace = bendPace(unit, dm, tickSeconds) / 1.32, lead = Math.min(pace * 1.5, unit.route.length * 0.25);
    const place = (unit.lastDist + lead) % unit.route.length;
    const car = drivers.drive({
      id, place, length: unit.route.length, pace: Math.min(unit.pace, pace * 1.32), routeIdx: unit.spec.routeIndex,
      long: unit.long, wide: unit.wide, metre: dm, tickSeconds, open: true, at: unit.at, red,
      // A heavy truck and a police car keep to their lane. Only locked at a crossing they make a little room.
      ...(unit.spec.kind !== "car1" && { room: () => [0, 0, -2.4 * dm, 2.4 * dm] as const }),
    });
    if (!car || car.hidden || car.dist >= unit.route.length - 0.35 || car.dist < unit.lastDist - 4) {
      unit.done = true;
      drivers.drop(id);
      state.finished.add(id);
      if (unit.spec.cargo) {
        state.finished.add(unit.spec.cargo.id);
        hideFlowCar(drivers, unit.spec.cargo.id, unit.route, view.driveSide, scale, tickSeconds);
      }
      if (unit.spec.kind === "car1") hideFlowCar(drivers, unit.spec.id, unit.route, view.driveSide, scale, tickSeconds);
      state.units.delete(id);
    } else {
      unit.lastDist = car.dist;
    }
  }
}

/** Emits interpolated poses for all departing police, tow trucks (+ loaded Car 0), and Car 1 still driving to route end. */
export function emitAccidentDepart(
  drivers: RoadDrivers | undefined,
  bounds: readonly [number, number, number, number],
  map: CityMap | undefined,
  tSec: number,
): RoadTrafficPose[] {
  const state = drivers && departByDrivers.get(drivers);
  if (!state || !state.units.size) return [];
  const out: RoadTrafficPose[] = [];
  const [minX, maxX, minZ, maxZ] = bounds;
  for (const unit of state.units.values()) {
    if (unit.done) continue;
    const seen = drivers!.read(unit.spec.id, unit.route.length, true, unit.at);
    if (!seen || seen.hidden) continue;
    // It follows its lane itself, at an even pace round every corner.
    const [rx, , rz, rh] = unit.at(seen.dist), car = { ...seen, x: rx - Math.sin(rh) * seen.swerve, z: rz + Math.cos(rh) * seen.swerve, heading: rh };
    const alpha = routeEndFade(unit.route, car.dist, unit.pace);
    if (alpha <= 0) continue;
    if (car.x < minX - 10 || car.x > maxX + 10 || car.z < minZ - 10 || car.z > maxZ + 10) continue;
    // It makes room for a parked car over some metres, and leaves the place of the crash as slowly aside as it drives.
    if (unit.spec.kind !== "car1") {
      const kerb = unit.spec.tow?.kind === "flatbed" && unit.spec.tow.right ? 1 : -1, room = (d: number) => {
        const [x, , z, h] = d === car.dist ? [car.x, 0, car.z, car.heading] as const : unit.at(Math.min(unit.route.length - .1, d));
        return parkedClearNudge(x, z, h, unit.spec.lengthM * .5, unit.spec.widthM * .5, kerb, map);
      };
      const wide = [room(car.dist), room(car.dist + 4 / U)].reduce((p, q) => Math.abs(q) > Math.abs(p) ? q : p), most = Math.max(0, car.dist - unit.seenAt) * .2;
      unit.beside += Math.max(-most, Math.min(most, wide - unit.beside));
      unit.seenAt = car.dist;
    }
    // Locked at a crossing it is moved aside at once; it is seen to go there only as it rolls.
    let aside = 0;
    if (unit.spec.kind !== "car1") {
      const most = Math.max(0, car.dist - unit.shownAt) * .3 + Math.max(0, Math.min(.5, tSec - unit.shownSec)) * .3 / U;
      unit.swerve += Math.max(-most, Math.min(most, car.swerve - unit.swerve));
      unit.shownAt = car.dist; unit.shownSec = tSec;
      aside = unit.swerve - car.swerve;
    }
    const rolled = Math.min(1, Math.max(0, (car.dist - unit.spec.startDist) * U / 7)), still = 1 - rolled * rolled * (3 - 2 * rolled);
    const [ox, oz, oh] = unit.spec.offset ?? [0, 0, 0], heading = car.heading + oh * still;
    const across = unit.beside + aside;
    const ux = car.x - Math.sin(car.heading) * across + ox * still, uz = car.z + Math.cos(car.heading) * across + oz * still;
    const y = terrainRoadY(map, ux, uz), moving = car.speed > 0.05 * unit.pace;
    const tow = unit.spec.tow?.kind === "flatbed" ? { ...unit.spec.tow, amber: tSec % 0.82 < 0.38 } : unit.spec.tow;
    const response = unit.spec.response ? { ...unit.spec.response, siren: false, flash: null } : undefined;
    out.push({
      id: unit.spec.id, vehicleId: unit.spec.id, mode: unit.spec.mode,
      at: [ux, y, uz], heading, scale: unit.spec.scale,
      moving, waiting: !moving, ...(alpha < 1 && { alpha }),
      ...(unit.spec.driver && { driver: unit.spec.driver }),
      ...(unit.spec.riderCount && { riderCount: unit.spec.riderCount }),
      ...(unit.spec.railSeats && { railSeats: unit.spec.railSeats }),
      ...(response && { response }),
      ...(tow && { tow }),
      ...(unit.spec.damage && { damage: unit.spec.damage }),
    });
    if (unit.spec.cargo) {
      const c = Math.cos(car.heading), s = Math.sin(car.heading), bed = 1.25;
      const cx = ux - c * bed / U, cz = uz - s * bed / U;
      out.push({
        id: unit.spec.cargo.id, vehicleId: unit.spec.cargo.id, mode: unit.spec.cargo.mode,
        at: [cx, y + 0.96 / U, cz], heading: car.heading, scale: unit.spec.cargo.scale,
        moving, waiting: !moving, ...(alpha < 1 && { alpha }),
        damage: unit.spec.cargo.damage,
      });
    }
  }
  return out;
}
