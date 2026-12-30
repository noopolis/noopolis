// Pure, deterministic directed road-route chaining and session-driven unrecorded vehicle placement.
// Mirrors `street-crowd-placement.ts` for road vehicles: builds directed road routes from the live
// session's road links, places only the unrecorded count (`flows.byProfile[mode] - recorded[mode]`),
// offsets into the city's driving lane, and queues smoothly at live red signals with zero jump.
import { ROAD_Y } from "./city-map-levels.ts";
import type { SessionTrafficRoadMeta } from "./city-traffic-codec.ts";
import { flowSlot, routeEndFade } from "./street-flow-slots.ts";
import { buildSmoothedLaneCurve, sampleSmoothedLaneCurve } from "./street-road-curves.ts";
import { behindRed, queuedDistance, redAhead, type RoadSignalTiming, type RouteSignalStop } from "./street-signal-queue.ts";
export type { RoadSignalTiming, RouteSignalStop } from "./street-signal-queue.ts";
import { SIM_STEP, type Drive, type RoadDrivers } from "./street-car-following.ts";
import { throughRoads, type ThroughRoads } from "./through-traffic.ts";
import { worldUnitsPerMeter } from "@noopolis/model";
import type { ThroughFlow } from "../../../core/index.ts";
import { metres, routeMotion, VEHICLE_SIZES, type VehicleMotion } from "../../../shared/layout/index.ts";

export type RoadDriveSide = "left" | "right";
export type RoadSignalPhase = "green" | "amber" | "red";

export interface ViewRoadRoute {
  readonly index: number;
  readonly points: Float32Array;
  readonly cumLen: Float32Array;
  readonly headings?: Float32Array | undefined;
  readonly length: number;
  // Its length as through traffic takes it: a side street counts by its share.
  readonly busy: number;
  readonly open?: boolean | undefined;
  readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number;
  readonly signals: readonly RouteSignalStop[];
}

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
export const ROAD_FLOW_MODES = ["car", "van", "taxi"] as const;
const wrap = (value: number, mod: number): number => ((value % mod) + mod) % mod;

export function hashString(text: string): number {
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

/** Chains the session's directed road links into continuous C1-smoothed lane routes with signal stops. */
export function buildRoadRoutes(
  road: SessionTrafficRoadMeta | undefined, driveSide: RoadDriveSide = "right", scale = 0.7,
): { routes: ViewRoadRoute[]; totalLength: number } {
  if (!road || !road.nodes || !road.links) return { routes: [], totalLength: 0 };
  const rawNodes = road.nodes.split(",").map(Number);
  const rawLinks = road.links.split(",").map(Number);
  const rawOffsets = road.offsets ? road.offsets.split(",").map(Number) : undefined;
  if (rawNodes.length < 4 || rawLinks.length < 2) return { routes: [], totalLength: 0 };
  const nodeCount = Math.floor(rawNodes.length / 2), edgeCount = Math.floor(rawLinks.length / 2);
  const defaultOff = 0.56 * scale, kerbRadiusU = road.kerbRadiusU ?? 1.875, mergeTaperRatio = road.mergeTaperRatio ?? 4.5;
  const outEdges: number[][] = Array.from({ length: nodeCount }, () => []);
  const inDeg = new Int32Array(nodeCount), edgeFrom = new Int32Array(edgeCount), edgeTo = new Int32Array(edgeCount);
  const edgeOff = new Float32Array(edgeCount);
  for (let e = 0; e < edgeCount; e++) {
    const f = rawLinks[e * 2]!, t = rawLinks[e * 2 + 1]!;
    if (f < 0 || f >= nodeCount || t < 0 || t >= nodeCount || f === t) continue;
    edgeFrom[e] = f; edgeTo[e] = t;
    const o = rawOffsets?.[e];
    edgeOff[e] = o !== undefined && Number.isFinite(o) ? o : defaultOff;
    outEdges[f]!.push(e); inDeg[t]!++;
  }

  const used = new Uint8Array(edgeCount);
  const routes: ViewRoadRoute[] = [];
  let totalLength = 0;

  const pushRoute = (nodeSeq: readonly number[], edgeSeq: readonly number[]): void => {
    if (nodeSeq.length < 2) return;
    const coords: [number, number][] = nodeSeq.map((n) => [rawNodes[n * 2]!, rawNodes[n * 2 + 1]!]);
    const curve = buildSmoothedLaneCurve(coords, edgeSeq.map((e) => edgeOff[e]!), driveSide, kerbRadiusU, mergeTaperRatio);
    if (!curve || curve.length < 4) return;
    let way = 0, busy = 0;
    for (let i = 0; i < edgeSeq.length; i++) {
      const [a, b] = [coords[i]!, coords[i + 1]!], piece = Math.hypot(b[0] - a[0], b[1] - a[1]);
      way += piece;
      busy += piece * (road.sides?.[edgeSeq[i]!] === "1" ? road.sideShare ?? 1 : 1);
    }
    const stops: RouteSignalStop[] = [];
    for (let i = 0; i < nodeSeq.length; i++) {
      const sigIdx = road.signalNodes?.[nodeSeq[i]!], dist = curve.nodeDist[i] ?? 0;
      if (sigIdx !== undefined && dist > 2.5) stops.push({ dist, signalIdx: sigIdx });
    }
    const pLen = curve.points.length;
    const open = pLen >= 4 && Math.hypot(curve.points[0]! - curve.points[pLen - 2]!, curve.points[1]! - curve.points[pLen - 1]!) > .5;
    routes.push({
      index: routes.length, points: curve.points, cumLen: curve.cumLen, headings: curve.headings,
      length: curve.length, busy: curve.length * busy / Math.max(1e-6, way), open,
      minX: curve.minX, maxX: curve.maxX, minZ: curve.minZ, maxZ: curve.maxZ, signals: stops,
    });
    totalLength += curve.length;
  };

  const traceEdge = (startEdge: number): void => {
    used[startEdge] = 1;
    const seq = [edgeFrom[startEdge]!, edgeTo[startEdge]!], edges = [startEdge], visitedNodes = new Set<number>(seq);
    let prevNode = seq[0]!, curNode = seq[1]!;
    for (let hop = 0; hop < 80; hop++) {
      const px = rawNodes[prevNode * 2]!, pz = rawNodes[prevNode * 2 + 1]!;
      const cx = rawNodes[curNode * 2]!, cz = rawNodes[curNode * 2 + 1]!, h1 = Math.atan2(cz - pz, cx - px);
      let bestEdge = -1, bestDot = -0.25;
      for (const e of outEdges[curNode]!) {
        if (used[e]) continue;
        const nxt = edgeTo[e]!;
        if (nxt === prevNode) continue;
        const dot = Math.cos(Math.atan2(rawNodes[nxt * 2 + 1]! - cz, rawNodes[nxt * 2]! - cx) - h1);
        if (dot > bestDot) { bestDot = dot; bestEdge = e; }
      }
      if (bestEdge < 0) break;
      const nxt = edgeTo[bestEdge]!;
      used[bestEdge] = 1; seq.push(nxt); edges.push(bestEdge);
      if (visitedNodes.has(nxt)) break;
      visitedNodes.add(nxt); prevNode = curNode; curNode = nxt;
    }
    pushRoute(seq, edges);
  };

  // Trace from junctions/terminals first so long arterial chains form cleanly, then remaining loops.
  for (let e = 0; e < edgeCount; e++) if (!used[e] && (inDeg[edgeFrom[e]!]! !== 1 || outEdges[edgeFrom[e]!]!.length !== 1)) traceEdge(e);
  for (let e = 0; e < edgeCount; e++) if (!used[e]) traceEdge(e);
  return { routes, totalLength };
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

export function routeCounts(routes: readonly ViewRoadRoute[], totalLength: number, count: number, by: "length" | "busy" = "length"): Int32Array {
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

/** The through traffic of a moment: the session's tick, and how many road ticks go by in one of it. */
export interface ThroughDrive { readonly flow: ThroughFlow; readonly tick: number; readonly pace: number; readonly seconds?: number }
/** Warm-up and external-obstacle hook passed from road placement when drivers are active. */
export interface FlowWarmUp {
  readonly jumped?: boolean | undefined; readonly reserved?: ReadonlySet<string> | undefined;
  readonly block?: ((includeStatic: boolean, includeMoving: boolean, roadTick: number) => void) | undefined;
}
export const THROUGH_SLOTS = 10_000;
const NO_RED = (): number => Infinity;
const MODE_SPEED_FACTOR: Readonly<Record<"car" | "van" | "taxi", number>> = { car: 5.2, van: 4.5, taxi: 5.5 };

export function flowPace(seedHash: number, route: ViewRoadRoute, mode: (typeof ROAD_FLOW_MODES)[number], scale: number, driven: boolean) {
  const rand = seededRng(mixSeed(seedHash, route.index, ROAD_FLOW_MODES.indexOf(mode) + 11)), basePhase = rand();
  const speed = driven ? 5.24 * scale * (0.92 + seededRng(mixSeed(seedHash, route.index, 7))() * 0.16)
    : MODE_SPEED_FACTOR[mode] * scale * (0.9 + rand() * 0.2);
  return { basePhase, speed };
}
interface RouteWork {
  readonly route: ViewRoadRoute; readonly mode: "car" | "van" | "taxi";
  readonly basePhase: number; readonly speed: number; readonly density: number;
  readonly residents: number; readonly count: number; readonly passers: ThroughRoads | undefined;
  readonly long: number; readonly wide: number; readonly open: boolean;
  readonly at: (d: number) => [number, number, number, number];
}

// Recorded drivers leave the ordinary flow during both stepping and interpolation.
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
    const long = lengths[mIdx]!, wide = widths[mIdx]!;
    for (let r = 0; r < routes.length; r++) {
      const residents = counts?.[r] ?? 0, count = residents + (passers?.most[r] ?? 0);
      if (count <= 0) continue;
      const route = routes[r]!;
      if (route.maxX < minX - margin || route.minX > maxX + margin || route.maxZ < minZ - margin || route.minZ > maxZ + margin) continue;
      const { basePhase, speed } = flowPace(seedHash, route, mode, scale, !!drivers);
      const density = modeCounts.reduce((n, c, m) => n + (c?.[r] ?? 0) + (passingNow[m]?.[r] ?? 0), 0) / route.length;
      const at = (d: number) => sampleRoadRoute(route, d, driveSide, scale);
      const open = route.open ?? Math.hypot(route.points[0]! - route.points[route.points.length - 2]!, route.points[1]! - route.points[route.points.length - 1]!) > .5;
      work.push({ route, mode, basePhase, speed, density, residents, count, passers, long, wide, open, at });
    }
  }

  const bounded = maxX - minX < 1e5 && maxZ - minZ < 1e5;
  const readDrive: { id: string; place: number; length: number; pace: number; long: number; wide: number; metre: number; tickSeconds: number; open: boolean; at: (d: number) => [number, number, number, number]; red: () => number } = {
    id: "", place: 0, length: 1, pace: 1, long: 1, wide: 1, metre: driverMetre, tickSeconds, open: false, at: () => [0, ROAD_Y, 0, 0], red: NO_RED,
  };

  const emitDriven = (): void => {
    for (let w = 0; w < work.length; w++) {
      const { route, mode, basePhase, speed, residents, count, passers, long, wide, open, at } = work[w]!;
      for (let n = 0; n < count; n++) {
        const passer = n - residents, k = passer < 0 ? n : THROUGH_SLOTS + passer, id = `flow/${mode}/${route.index}/${k}`;
        if (warm?.reserved?.has(id)) continue;
        const read = drivers!.read(id, route.length, open, at);
        if (!read || read.hidden || read.x < minX || read.x > maxX || read.z < minZ || read.z > maxZ) continue;
        // Notify any wrapper around drivers.drive (such as verification harnesses) of the emitted car's dist.
        Object.assign(readDrive, { id, place: read.dist, length: route.length, pace: speed, long, wide, open, at });
        const car = drivers!.drive(readDrive) ?? read;
        if (passer >= 0) {
          const slotAt = wrap(flowSlot(basePhase, k) * route.length + renderTick * speed, route.length);
          const come = slotAt + (car.dist > slotAt + 1e-3 ? route.length : 0);
          if (passer >= passers!.since(through!.tick - come / speed / through!.pace)[route.index]!) continue;
        }
        const stands = car.speed < .05 * speed, alpha = routeEndFade(route, car.dist, speed);
        if (alpha <= 0) continue;
        const driven = { ...car };
        const travelAt = (t: number): number => { const ago = t - renderTick; return driven.travel + driven.speed * ago + driven.accel * ago * Math.max(0, ago) / 2; };
        const headingAt = (t: number): number => sampleRoadRoute(route, wrap(t, route.length), driveSide, scale)[3];
        out.push({
          id, vehicleId: id, mode, at: [car.x, ROAD_Y, car.z], heading: car.heading, scale, moving: !stands, waiting: stands, architecture,
          ...(alpha < 1 && { alpha }), motion: () => routeMotion(travelAt, headingAt, { tick: renderTick, tickSeconds, metre: motionMetre }, stands),
        });
      }
    }
  };

  const stepAt = (tick: number, emit: boolean): void => {
    const pad = emit ? 0 : DRIVER_MARGIN, x0 = minX - pad, x1 = maxX + pad, z0 = minZ - pad, z1 = maxZ + pad;
    const sessionTick = through ? through.tick - (renderTick - tick) / through.pace : tick, strict = Boolean(drivers);
    for (let w = 0; w < work.length; w++) {
      const { route, mode, basePhase, speed, density, residents, count, passers, long, wide, open, at } = work[w]!;
      for (let n = 0; n < count; n++) {
        const passer = n - residents, k = passer < 0 ? n : THROUGH_SLOTS + passer, id = `flow/${mode}/${route.index}/${k}`;
        if (warm?.reserved?.has(id)) continue;
        const slot = flowSlot(basePhase, k) * route.length, baseRaw = slot + tick * speed;
        if (!emit && drivers && bounded && route.length > 60 && !drivers.has(id)) {
          const rough = at(wrap(baseRaw, route.length));
          if (rough[0] < x0 - 40 || rough[0] > x1 + 40 || rough[2] < z0 - 40 || rough[2] > z1 + 40) continue;
        }
        const { dist: baseDist, waiting } = signalControlledDistance(baseRaw, route, signals, tick, speed, scale, density, tickSeconds, strict);
        const drive: Drive | undefined = drivers && {
          id, place: baseDist, length: route.length, pace: speed, long, wide, metre: driverMetre, tickSeconds, open, at,
          red: (d, spd) => Math.min(redAhead(route, signals, d, tick, scale, spd), redAhead(route, signals, d, Math.max(0, tick - SIM_STEP + 1e-4), scale, spd)),
        };
        let car = drive && drivers!.drive(drive);
        if (passer >= 0) {
          const slotAt = wrap(baseRaw, route.length), refDist = car ? car.dist : baseDist;
          const come = slotAt + (refDist > slotAt + 1e-3 ? route.length : 0);
          if (passer >= passers!.since(sessionTick - come / speed / through!.pace)[route.index]!) continue;
        }
        const attempts = !car && (accept || drivers) ? 16 : 1;
        for (let attempt = 0; attempt < attempts; attempt++) {
          let dist = car ? car.dist : attempt === 0 ? baseDist : wrap(baseDist - attempt * 3.6 * scale, route.length);
          if (!car && drivers) dist = behindRed(route, signals, dist, tick, scale);
          const spot = car ? null : at(dist), x = car ? car.x : spot![0], z = car ? car.z : spot![2], heading = car ? car.heading : spot![3];
          if (x < x0 || x > x1 || z < z0 || z > z1) { if (attempt === 0) break; continue; }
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
    const target = renderTick <= 0 ? 0 : Math.ceil(renderTick / SIM_STEP - 1e-9) * SIM_STEP, sim = drivers.atTick(), cov = drivers.bounds(), prevRender = drivers.renderAt();
    const outside = !cov || minX < cov[0] - 1e-6 || maxX > cov[1] + 1e-6 || minZ < cov[2] - 1e-6 || maxZ > cov[3] + 1e-6;
    const disjoint = Boolean(cov && (maxX < cov[0] || minX > cov[1] || maxZ < cov[2] || minZ > cov[3]));
    const paused = sim !== undefined && Math.abs(target - sim) <= 1e-9 && prevRender !== undefined && Math.abs(renderTick - prevRender) <= 1e-6;
    const fresh = warm?.jumped || sim === undefined || target < sim - 1e-9 || target - sim > 3 || disjoint || (paused && outside);
    if (fresh && sim !== undefined) drivers.clear();
    if (fresh || target > sim! + 1e-9) {
      const start = fresh ? (target <= 0 ? 0 : Math.max(0, target - WARMUP_TICKS)) : sim! + SIM_STEP;
      for (let t = start; t <= target + 1e-9; t += SIM_STEP) {
        const atTick = Math.round(t * 1000) / 1000, first = t === start;
        drivers.begin(atTick, !first, fresh);
        warm?.block?.(first, !fresh || atTick >= target - 4 - 1e-9, atTick);
        stepAt(atTick, false);
      }
      drivers.cover(bounds);
    }
    drivers.interp(renderTick);
    emitDriven();
  } else stepAt(renderTick, true);
  return out;
}
