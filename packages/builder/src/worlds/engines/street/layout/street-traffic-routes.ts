// Pure, deterministic directed road-route chaining and session-driven unrecorded vehicle placement.
// Mirrors `street-crowd-placement.ts` for road vehicles: builds directed road routes from the live
// session's road links, places only the unrecorded count (`flows.byProfile[mode] - recorded[mode]`),
// offsets into the city's driving lane, and queues smoothly at live red signals with zero jump.
import { ROAD_Y } from "./city-map-levels.ts";
import { flowSlot, routeEndFade } from "./street-flow-slots.ts";
import { sampleSmoothedLaneCurve } from "./street-road-curves.ts";
import { buildContinuousRoadRoutes, buildLegacyRoadRoutes, type RoadDriveSide, type ViewRoadRoute } from "./street-route-loops.ts";
import { behindRed, queuedDistance, redAhead, type RoadSignalTiming } from "./street-signal-queue.ts";
export type { RoadSignalTiming, RouteSignalStop } from "./street-signal-queue.ts";
export { buildContinuousRoadRoutes as buildRoadRoutes, buildLegacyRoadRoutes, type RoadDriveSide, type ViewRoadRoute };
import { SIM_STEP, type Drive, type RoadDrivers } from "./street-car-following.ts";
import type { RoadRoom, Room } from "./street-road-room.ts";
import { throughRoads, type ThroughRoads } from "./through-traffic.ts";
import { worldUnitsPerMeter } from "@noopolis/model";
import type { ThroughFlow } from "../../../core/index.ts";
import { metres, routeMotion, VEHICLE_SIZES, type VehicleMotion } from "../../../shared/layout/index.ts";

export type RoadSignalPhase = "green" | "amber" | "red";

export interface FlowVehiclePose {
  readonly id: string; readonly vehicleId: string; readonly mode: "car" | "van" | "taxi";
  readonly at: [number, number, number]; readonly heading: number; readonly scale: number;
  readonly moving: boolean; readonly waiting: boolean; readonly architecture: string;
  // Below 1 while the vehicle enters at the start of an open route or leaves at its end.
  readonly alpha?: number;
  // How it rolls, brakes and turns this moment, worked out only for the vehicles drawn as models.
  readonly motion: () => VehicleMotion;
}

const AMBER_TICKS = 1, WARMUP_TICKS = 40, DRIVER_MARGIN = 12;
const ROAD_FLOW_MODES = ["car", "van", "taxi"] as const;
const wrap = (value: number, mod: number): number => ((value % mod) + mod) % mod;

function hashString(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

function mixSeed(a: number, b: number, c: number): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul((h ^ b) ^ (h >>> 13), 0xc2b2ae35);
  h = Math.imul((h ^ c) ^ (h >>> 16), 0x27d4eb2d);
  return (h ^ (h >>> 15)) >>> 0;
}

function seededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Computes a cyclic signal's live green / amber / red phase from the current tick. */
export function signalPhaseAt(signal: RoadSignalTiming, tick: number): RoadSignalPhase {
  const cycle = Math.max(2, signal.cycleTicks);
  const phase = wrap(Math.floor(tick) - signal.offsetTicks, cycle);
  if (phase < Math.max(1, signal.openTicks - AMBER_TICKS)) return "green";
  return phase < signal.openTicks ? "amber" : "red";
}

/** Lateral lane offset vector in world XZ for a heading and drive side. */
export function laneOffsetXZ(heading: number, driveSide: RoadDriveSide, scale: number): readonly [number, number] {
  const offset = 0.56 * scale * (driveSide === "left" ? -1 : 1);
  return [-Math.sin(heading) * offset, Math.cos(heading) * offset];
}

/** Stateless, continuous position along `route` that queues at red signals (street-signal-queue.ts). */
export function signalControlledDistance(
  rawDist: number, route: ViewRoadRoute, signals: readonly RoadSignalTiming[], renderTick: number,
  speed: number, scale: number, density = 0, tickSeconds = 1, strictAmber = false,
): { dist: number; waiting: boolean } {
  return queuedDistance(rawDist, route, signals, renderTick, speed, scale, density, tickSeconds, strictAmber);
}

/** Samples world XZ position and C1-smooth heading along a directed road route. */
export function sampleRoadRoute(
  route: ViewRoadRoute, distance: number, driveSide: RoadDriveSide, scale: number,
): [x: number, y: number, z: number, heading: number] {
  if (route.headings && route.headings.length === route.cumLen.length) {
    return sampleSmoothedLaneCurve(route.points, route.cumLen, route.headings, distance);
  }
  const { points, cumLen } = route;
  let lo = 0, hi = cumLen.length - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >>> 1;
    if (cumLen[mid]! <= distance) lo = mid; else hi = mid - 1;
  }
  const d0 = cumLen[lo]!, d1 = cumLen[lo + 1]!, t = Math.max(0, Math.min(1, (distance - d0) / Math.max(1e-6, d1 - d0)));
  const ax = points[lo * 2]!, az = points[lo * 2 + 1]!, dx = points[(lo + 1) * 2]! - ax, dz = points[(lo + 1) * 2 + 1]! - az;
  const heading = Math.atan2(dz, dx), [lx, lz] = laneOffsetXZ(heading, driveSide, scale);
  return [ax + dx * t + lx, ROAD_Y, az + dz * t + lz, heading];
}

const lastCounts = new WeakMap<readonly ViewRoadRoute[], Map<string, Int32Array>>();
const busyTotals = new WeakMap<readonly ViewRoadRoute[], number>();

function routeCounts(routes: readonly ViewRoadRoute[], totalLength: number, count: number, by: "length" | "busy" = "length"): Int32Array {
  let known = lastCounts.get(routes);
  if (!known) lastCounts.set(routes, (known = new Map()));
  const key = `${by}|${totalLength}|${count}`, cached = known.get(key);
  if (cached) return cached;
  const counts = new Int32Array(routes.length);
  const remainders: { idx: number; frac: number }[] = [];
  let assigned = 0;
  for (let r = 0; r < routes.length; r++) {
    const expected = (count * routes[r]![by]) / totalLength, whole = Math.floor(expected);
    counts[r] = whole; assigned += whole;
    remainders.push({ idx: r, frac: expected - whole });
  }
  const left = count - assigned;
  if (left > 0) {
    remainders.sort((a, b) => b.frac - a.frac || a.idx - b.idx);
    for (let i = 0; i < left && i < remainders.length; i++) counts[remainders[i]!.idx]!++;
  }
  if (known.size >= 96) known.delete(known.keys().next().value!);
  known.set(key, counts);
  return counts;
}

/** The room along a route, in steps of one unit, for the widest car: from just behind it to a few metres ahead. */
const roomTables = new WeakMap<ViewRoadRoute, Float32Array>();
function roomAlong(route: ViewRoadRoute, room: RoadRoom, driveSide: RoadDriveSide, scale: number): (dist: number) => Room {
  const steps = Math.ceil(route.length) + 1, known = roomTables.get(route), table = known ?? new Float32Array(steps * 4).fill(NaN);
  if (!known) roomTables.set(route, table);
  const { length, width } = VEHICLE_SIZES.van, long = metres(length) * scale / 2, wide = metres(width) * scale / 2, out: [number, number, number, number] = [0, 0, 0, 0];
  return (dist) => {
    out[0] = out[2] = -Infinity; out[1] = out[3] = Infinity;
    for (let k = Math.max(0, Math.floor(dist)); k < steps && k <= dist + 4; k++) {
      if (Number.isNaN(table[k * 4]!)) { const [x, , z, h] = sampleRoadRoute(route, Math.min(k, route.length), driveSide, scale); table.set(room(x, z, h, long, wide), k * 4); }
      for (let j = 0; j < 4; j++) out[j] = j % 2 ? Math.min(out[j]!, table[k * 4 + j]!) : Math.max(out[j]!, table[k * 4 + j]!);
    }
    return out;
  };
}

/** The through traffic of a moment: the session's tick, and how many road ticks go by in one of it. */
export interface ThroughDrive { readonly flow: ThroughFlow; readonly tick: number; readonly pace: number }
/** Warm-up and external-obstacle hook passed from road placement when drivers are active. */
export interface FlowWarmUp {
  /** The clock stands still and the view grows: what is driven in the known area stays as it is. */
  readonly widens?: boolean | undefined;
  readonly jumped?: boolean | undefined;
  readonly room?: RoadRoom | undefined;
  readonly block?: ((includeStatic: boolean, includeMoving: boolean, roadTick: number, fresh: boolean) => void) | undefined;
}
const THROUGH_SLOTS = 10_000;
const NO_RED = (): number => Infinity;
const MODE_SPEED_FACTOR: Readonly<Record<"car" | "van" | "taxi", number>> = { car: 5.2, van: 4.5, taxi: 5.5 };

interface RouteWork {
  readonly route: ViewRoadRoute; readonly mode: "car" | "van" | "taxi";
  readonly basePhase: number; readonly speed: number; readonly density: number;
  readonly residents: number; readonly count: number; readonly passers: ThroughRoads | undefined;
  readonly long: number; readonly wide: number; readonly open: boolean;
  readonly at: (d: number) => [number, number, number, number];
}

type Bounds = readonly [number, number, number, number];
const roadTarget = (tick: number): number => tick <= 0 ? 0 : Math.ceil(tick / SIM_STEP - 1e-9) * SIM_STEP;
/** Whether the clock stands still and the camera shows ground the cars have not been driven on yet: they run in anew then. */
export function turnedPast(drivers: RoadDrivers, renderTick: number, [minX, maxX, minZ, maxZ]: Bounds): boolean {
  const sim = drivers.atTick(), before = drivers.renderAt(), cov = drivers.bounds();
  if (sim === undefined || before === undefined || Math.abs(roadTarget(renderTick) - sim) > 1e-9 || Math.abs(renderTick - before) > 1e-6) return false;
  return !cov || minX < cov[0] - 1e-6 || maxX > cov[1] + 1e-6 || minZ < cov[2] - 1e-6 || maxZ > cov[3] + 1e-6;
}
/** The view with an eighth of its size around it, so a camera that turns on meets cars already driven, not a new run-in at every picture. */
export const roomToTurn = ([minX, maxX, minZ, maxZ]: Bounds): Bounds => {
  const x = (maxX - minX) / 8, z = (maxZ - minZ) / 8;
  return [minX - x, maxX + x, minZ - z, maxZ + z];
};

/**
 * Places unrecorded moving cohort road vehicles strictly from the session's `flows.byProfile` counts
 * minus already-recorded moving vehicles, along the session's directed road routes with live signal queuing.
 */
export function visibleFlowVehicles(
  routes: readonly ViewRoadRoute[], totalLength: number, signals: readonly RoadSignalTiming[], driveSide: RoadDriveSide,
  flowsByProfile: Readonly<Record<string, number>> | undefined, recordedByMode: Readonly<Record<string, number>>,
  bounds: readonly [number, number, number, number], renderTick: number, scale: number, architecture: string, seed: string,
  accept?: (x: number, z: number, heading: number, mode: "car" | "van" | "taxi") => boolean,
  tickSeconds = 1, through?: ThroughDrive, drivers?: RoadDrivers, warm?: FlowWarmUp,
): FlowVehiclePose[] {
  if (!(flowsByProfile || through) || !routes.length || totalLength <= 0) return [];
  const [minX, maxX, minZ, maxZ] = bounds, seedHash = hashString(seed || "noopolis");
  const out: FlowVehiclePose[] = [];
  const modeCounts = ROAD_FLOW_MODES.map((mode) => {
    const unrecorded = Math.max(0, Math.round(flowsByProfile?.[mode] ?? 0) - (recordedByMode[mode] ?? 0));
    return unrecorded > 0 ? routeCounts(routes, totalLength, unrecorded) : null;
  });
  let busy = 0;
  if (through) {
    const cached = busyTotals.get(routes);
    if (cached !== undefined) busy = cached;
    else { busy = routes.reduce((sum, route) => sum + route.busy, 0); busyTotals.set(routes, busy); }
  }
  const passing = ROAD_FLOW_MODES.map((mode) => through && throughRoads(through.flow, mode, (count) => routeCounts(routes, busy, count, "busy")));
  const passingNow = passing.map((roads) => roads?.since(Infinity));
  const motionMetre = worldUnitsPerMeter(scale), driverMetre = metres(1) * scale;
  const lengths = ROAD_FLOW_MODES.map((mode) => VEHICLE_SIZES[mode === "car" ? "sedan" : mode].length * driverMetre);
  const widths = ROAD_FLOW_MODES.map((mode) => VEHICLE_SIZES[mode === "car" ? "sedan" : mode].width * driverMetre);
  const margin = drivers ? DRIVER_MARGIN : 6;

  const work: RouteWork[] = [];
  for (let mIdx = 0; mIdx < ROAD_FLOW_MODES.length; mIdx++) {
    const mode = ROAD_FLOW_MODES[mIdx]!, counts = modeCounts[mIdx], passers = passing[mIdx];
    if (!counts && !passers) continue;
    const baseSpeed = MODE_SPEED_FACTOR[mode] * scale, long = lengths[mIdx]!, wide = widths[mIdx]!;
    for (let r = 0; r < routes.length; r++) {
      const residents = counts?.[r] ?? 0, count = residents + (passers?.most[r] ?? 0);
      if (count <= 0) continue;
      const route = routes[r]!;
      if (route.maxX < minX - margin || route.minX > maxX + margin || route.maxZ < minZ - margin || route.minZ > maxZ + margin) continue;
      const rand = seededRng(mixSeed(seedHash, route.index, mIdx + 11));
      const basePhase = rand();
      // With single-lane car-following active, vehicles on the same route share one stream speed so slower vans do not build unbounded queues.
      const speed = drivers
        ? 5.24 * scale * (0.92 + seededRng(mixSeed(seedHash, route.index, 7))() * 0.16)
        : baseSpeed * (0.9 + rand() * 0.2);
      const density = modeCounts.reduce((n, c, m) => n + (c?.[r] ?? 0) + (passingNow[m]?.[r] ?? 0), 0) / route.length;
      const at = (d: number) => sampleRoadRoute(route, d, driveSide, scale);
      const open = route.open ?? Math.hypot(route.points[0]! - route.points[route.points.length - 2]!, route.points[1]! - route.points[route.points.length - 1]!) > .5;
      work.push({ route, mode, basePhase, speed, density, residents, count, passers, long, wide, open, at });
    }
  }

  const bounded = maxX - minX < 1e5 && maxZ - minZ < 1e5;
  const inNoPop = (x: number, z: number): boolean => bounded && x >= minX && x <= maxX && z >= minZ && z <= maxZ;
  const routeAtCache = new Map<number, (d: number) => [number, number, number, number]>();
  const hopCache = new Map<number, ((over: number, fromX: number, fromZ: number) => { route: number; dist: number; spot: [number, number, number, number] } | null) | undefined>();
  const samplerOf = (r: ViewRoadRoute): ((d: number) => [number, number, number, number]) => {
    let fn = routeAtCache.get(r.index);
    if (!fn) { fn = (d: number) => sampleRoadRoute(r, d, driveSide, scale); routeAtCache.set(r.index, fn); }
    return fn;
  };
  const roomCache = new Map<number, (dist: number) => Room>();
  const roomOf = (r: ViewRoadRoute): ((dist: number) => Room) | undefined => {
    if (!warm?.room) return undefined;
    let fn = roomCache.get(r.index);
    if (!fn) roomCache.set(r.index, (fn = roomAlong(r, warm.room, driveSide, scale)));
    return fn;
  };
  const isOpenRoute = (r: ViewRoadRoute): boolean =>
    r.open ?? Math.hypot(r.points[0]! - r.points[r.points.length - 2]!, r.points[1]! - r.points[r.points.length - 1]!) > .5;
  const hopOf = (r: ViewRoadRoute) => {
    if (!r.next) return undefined;
    if (hopCache.has(r.index)) return hopCache.get(r.index);
    const tgt = routes[r.next.route], baseD = r.next.dist;
    const fn = tgt ? (over: number, fromX: number, fromZ: number) => {
      const atTgt = samplerOf(tgt), p0 = atTgt(baseD);
      const dist = Math.min(tgt.length - .05, baseD + Math.max(0, over - Math.hypot(p0[0] - fromX, p0[2] - fromZ)));
      return { route: tgt.index, dist, spot: atTgt(dist) };
    } : undefined;
    hopCache.set(r.index, fn);
    return fn;
  };
  const readDrive: { id: string; place: number; length: number; pace: number; long: number; wide: number; metre: number; tickSeconds: number; open: boolean; at: (d: number) => [number, number, number, number]; red: () => number } = {
    id: "", place: 0, length: 1, pace: 1, long: 1, wide: 1, metre: driverMetre, tickSeconds, open: false, at: () => [0, ROAD_Y, 0, 0], red: NO_RED,
  };

  const emitDriven = (): void => {
    for (let w = 0; w < work.length; w++) {
      const { route, mode, basePhase, speed, residents, count, passers, long, wide, open, at } = work[w]!;
      for (let n = 0; n < count; n++) {
        const passer = n - residents, k = passer < 0 ? n : THROUGH_SLOTS + passer, id = `flow/${mode}/${route.index}/${k}`;
        const activeIdx = drivers!.routeOf?.(id), hopped = activeIdx !== undefined && activeIdx !== route.index;
        const active = hopped ? (routes[activeIdx] ?? route) : route;
        const activeOpen = hopped ? isOpenRoute(active) : open, activeAt = hopped ? samplerOf(active) : at;
        const read = drivers!.read(id, active.length, activeOpen, activeAt);
        if (!read || read.hidden || read.x < minX || read.x > maxX || read.z < minZ || read.z > maxZ) continue;
        // Notify any wrapper around drivers.drive (such as verification harnesses) of the emitted car's dist.
        Object.assign(readDrive, { id, place: read.dist, length: active.length, pace: speed, long, wide, open: activeOpen, at: activeAt });
        const car = drivers!.drive(readDrive) ?? read;
        if (passer >= 0 && !hopped) {
          const slotAt = wrap(flowSlot(basePhase, k) * route.length + renderTick * speed, route.length);
          const come = slotAt + (car.dist > slotAt + 1e-3 ? route.length : 0);
          if (passer >= passers!.since(through!.tick - come / speed / through!.pace)[route.index]! && !inNoPop(car.x, car.z)) continue;
        }
        const stands = car.speed < .05 * speed, alpha = active.next ? 1 : routeEndFade(active, car.dist, speed);
        if (alpha <= 0) continue;
        const driven = { ...car };
        const travelAt = (t: number): number => { const ago = t - renderTick; return driven.travel + driven.speed * ago + driven.accel * ago * Math.max(0, ago) / 2; };
        const headingAt = (t: number): number => sampleRoadRoute(active, wrap(t, active.length), driveSide, scale)[3];
        out.push({
          id, vehicleId: id, mode, at: [car.x, ROAD_Y, car.z], heading: car.heading, scale, moving: !stands, waiting: stands, architecture,
          ...(alpha < 1 && { alpha }), motion: () => routeMotion(travelAt, headingAt, { tick: renderTick, tickSeconds, metre: motionMetre }, stands),
        });
      }
    }
  };

  const stepAt = (tick: number, emit: boolean, warming = false): void => {
    const pad = emit ? 0 : DRIVER_MARGIN, x0 = minX - pad, x1 = maxX + pad, z0 = minZ - pad, z1 = maxZ + pad;
    const sessionTick = through ? through.tick - (renderTick - tick) / through.pace : tick, strict = Boolean(drivers);
    for (let w = 0; w < work.length; w++) {
      const { route, mode, basePhase, speed, density, residents, count, passers, long, wide, open, at } = work[w]!;
      for (let n = 0; n < count; n++) {
        const passer = n - residents, k = passer < 0 ? n : THROUGH_SLOTS + passer, id = `flow/${mode}/${route.index}/${k}`;
        const activeIdx = drivers?.routeOf?.(id), hopped = activeIdx !== undefined && activeIdx !== route.index;
        const active = hopped ? (routes[activeIdx] ?? route) : route;
        const slot = flowSlot(basePhase, k) * route.length, baseRaw = slot + tick * speed;
        if (!emit && drivers && bounded && route.length > 60 && !drivers.has(id)) {
          const rough = at(wrap(baseRaw, route.length));
          if (rough[0] < x0 - 40 || rough[0] > x1 + 40 || rough[2] < z0 - 40 || rough[2] > z1 + 40) continue;
        }
        const { dist: baseDist, waiting } = hopped ? { dist: 0, waiting: false } : signalControlledDistance(baseRaw, route, signals, tick, speed, scale, density, tickSeconds, strict);
        const activeAt = hopped ? samplerOf(active) : at, activeOpen = hopped ? isOpenRoute(active) : open;
        const drive: Drive | undefined = drivers && {
          id, place: baseDist, length: active.length, pace: speed, long, wide, metre: driverMetre, tickSeconds, open: activeOpen,
          routeIdx: active.index, freeFlow: hopped, at: activeAt, hop: hopOf(active), room: roomOf(active),
          red: (d, spd) => Math.min(redAhead(active, signals, d, tick, scale, spd), redAhead(active, signals, d, Math.max(0, tick - SIM_STEP + 1e-4), scale, spd)),
        };
        let car = drive && drivers!.drive(drive);
        if (passer >= 0 && !hopped) {
          const slotAt = wrap(baseRaw, route.length), refDist = car ? car.dist : baseDist;
          const come = slotAt + (refDist > slotAt + 1e-3 ? route.length : 0);
          if (passer >= passers!.since(sessionTick - come / speed / through!.pace)[route.index]! && !(car && !car.hidden && !warming && inNoPop(car.x, car.z))) continue;
        }
        const attempts = !car && (accept || drivers) ? 16 : 1;
        for (let attempt = 0; attempt < attempts; attempt++) {
          let dist = car ? car.dist : attempt === 0 ? baseDist : wrap(baseDist - attempt * 3.6 * scale, route.length);
          if (!car && drivers) dist = behindRed(route, signals, dist, tick, scale);
          const spot = car ? null : at(dist), x = car ? car.x : spot![0], z = car ? car.z : spot![2], heading = car ? car.heading : spot![3];
          if (x < x0 || x > x1 || z < z0 || z > z1) { if (attempt === 0) break; continue; }
          if (!car && drive && !warming && inNoPop(x, z)) { drivers!.enter(drive, dist, true); break; }
          const blocked = !car && (drivers ? !drivers.free(x, z, heading, long, wide, .16 * driverMetre) : Boolean(accept && !accept(x, z, heading, mode)));
          if (blocked) { if (drive && attempt === attempts - 1) drivers!.enter(drive, 0, true); continue; }
          car ??= drive && drivers!.enter(drive, dist, false);
          if (!emit || car?.hidden) break;
          const alpha = routeEndFade(route, dist, speed);
          if (alpha <= 0) break;
          const back = wrap(baseDist - dist + route.length / 2, route.length) - route.length / 2;
          const travelAt = (t: number): number => {
            const raw = slot + t * speed, held = signalControlledDistance(raw, route, signals, t, speed, scale, density, tickSeconds, false).dist;
            return raw - (wrap(raw - held + route.length / 2, route.length) - route.length / 2) - back;
          };
          const headingAt = (t: number): number => sampleRoadRoute(route, wrap(t, route.length), driveSide, scale)[3];
          out.push({
            id, vehicleId: id, mode, at: [x, ROAD_Y, z], heading, scale, moving: !waiting, waiting, architecture,
            ...(alpha < 1 && { alpha }), motion: () => routeMotion(travelAt, headingAt, { tick: renderTick, tickSeconds, metre: motionMetre }, waiting),
          });
          break;
        }
      }
    }
  };

  if (drivers) {
    const target = roadTarget(renderTick), sim = drivers.atTick(), cov = drivers.bounds();
    const disjoint = Boolean(cov && (maxX < cov[0] || minX > cov[1] || maxZ < cov[2] || minZ > cov[3]));
    const fresh = warm?.jumped || sim === undefined || target < sim - 1e-9 || target - sim > 3 || disjoint || turnedPast(drivers, renderTick, bounds);
    const join = fresh && warm?.widens ? drivers.widen() : undefined;
    if (fresh && !join && sim !== undefined) drivers.clear();
    if (fresh || target > sim! + 1e-9) {
      const start = fresh ? (target <= 0 ? 0 : Math.max(0, target - WARMUP_TICKS)) : sim! + SIM_STEP;
      for (let t = start; t <= target + 1e-9; t += SIM_STEP) {
        const atTick = Math.round(t * 1000) / 1000, first = t === start;
        drivers.begin(atTick, !first, fresh);
        warm?.block?.(first, !fresh || atTick >= target - 4 - 1e-9, atTick, fresh);
        stepAt(atTick, false, fresh);
      }
      join?.();
      drivers.cover(bounds);
    }
    drivers.interp(renderTick);
    emitDriven();
  } else stepAt(renderTick, true);
  return out;
}
