// Pure, deterministic directed road-route chaining and session-driven unrecorded vehicle placement.
// Mirrors `street-crowd-placement.ts` for road vehicles: builds directed road routes from the live
// session's road links, places only the unrecorded count (`flows.byProfile[mode] - recorded[mode]`),
// offsets into the city's driving lane, and queues smoothly at live red signals with zero jump.
import { ROAD_Y } from "./city-map-levels.ts";
import type { SessionTrafficRoadMeta } from "./city-traffic-codec.ts";
import { flowSlot, routeEndFade } from "./street-flow-slots.ts";
import { buildSmoothedLaneCurve, sampleSmoothedLaneCurve } from "./street-road-curves.ts";
import { queuedDistance, redAhead, type RoadSignalTiming, type RouteSignalStop } from "./street-signal-queue.ts";
export type { RoadSignalTiming, RouteSignalStop } from "./street-signal-queue.ts";
import type { Drive, RoadDrivers } from "./street-car-following.ts";
import { throughRoads } from "./through-traffic.ts";
import { worldUnitsPerMeter } from "@noopolis/model";
import type { ThroughFlow } from "../../../core/index.ts";
import { routeMotion, VEHICLE_SIZES, type VehicleMotion } from "../../../shared/layout/index.ts";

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
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly signals: readonly RouteSignalStop[];
}

export interface FlowVehiclePose {
  readonly id: string;
  readonly vehicleId: string;
  readonly mode: "car" | "van" | "taxi";
  readonly at: [number, number, number];
  readonly heading: number;
  readonly scale: number;
  readonly moving: boolean;
  readonly waiting: boolean;
  readonly architecture: string;
  // Below 1 while the vehicle enters at the start of an open route or leaves at its end.
  readonly alpha?: number;
  // How it rolls, brakes and turns this moment, worked out only for the vehicles drawn as models.
  readonly motion: () => VehicleMotion;
}

const AMBER_TICKS = 1;
export const ROAD_FLOW_MODES = ["car", "van", "taxi"] as const;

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
  if (phase < signal.openTicks) return "amber";
  return "red";
}

/** Lateral lane offset vector in world XZ for a heading and drive side. */
export function laneOffsetXZ(heading: number, driveSide: RoadDriveSide, scale: number): readonly [number, number] {
  const side = driveSide === "left" ? -1 : 1;
  const offset = 0.56 * scale * side;
  return [-Math.sin(heading) * offset, Math.cos(heading) * offset];
}

/** Chains the session's directed road links into continuous C1-smoothed lane routes with signal stops. */
export function buildRoadRoutes(
  road: SessionTrafficRoadMeta | undefined,
  driveSide: RoadDriveSide = "right",
  scale = 0.7,
): { routes: ViewRoadRoute[]; totalLength: number } {
  if (!road || !road.nodes || !road.links) return { routes: [], totalLength: 0 };
  const rawNodes = road.nodes.split(",").map(Number);
  const rawLinks = road.links.split(",").map(Number);
  const rawOffsets = road.offsets ? road.offsets.split(",").map(Number) : undefined;
  if (rawNodes.length < 4 || rawLinks.length < 2) return { routes: [], totalLength: 0 };
  const nodeCount = Math.floor(rawNodes.length / 2);
  const edgeCount = Math.floor(rawLinks.length / 2);
  const defaultOff = 0.56 * scale;
  const kerbRadiusU = road.kerbRadiusU ?? 1.875;
  const mergeTaperRatio = road.mergeTaperRatio ?? 4.5;
  const outEdges: number[][] = Array.from({ length: nodeCount }, () => []);
  const inDeg = new Int32Array(nodeCount);
  const edgeFrom = new Int32Array(edgeCount);
  const edgeTo = new Int32Array(edgeCount);
  const edgeOff = new Float32Array(edgeCount);
  for (let e = 0; e < edgeCount; e++) {
    const f = rawLinks[e * 2]!, t = rawLinks[e * 2 + 1]!;
    if (f < 0 || f >= nodeCount || t < 0 || t >= nodeCount || f === t) continue;
    edgeFrom[e] = f;
    edgeTo[e] = t;
    const o = rawOffsets?.[e];
    edgeOff[e] = o !== undefined && Number.isFinite(o) ? o : defaultOff;
    outEdges[f]!.push(e);
    inDeg[t]!++;
  }

  const used = new Uint8Array(edgeCount);
  const routes: ViewRoadRoute[] = [];
  let totalLength = 0;

  const pushRoute = (nodeSeq: readonly number[], edgeSeq: readonly number[]): void => {
    if (nodeSeq.length < 2) return;
    const coords: [number, number][] = nodeSeq.map((n) => [rawNodes[n * 2]!, rawNodes[n * 2 + 1]!]);
    const offsets = edgeSeq.map((e) => edgeOff[e]!);
    const curve = buildSmoothedLaneCurve(coords, offsets, driveSide, kerbRadiusU, mergeTaperRatio);
    if (!curve || curve.length < 4) return;
    let way = 0, busy = 0;
    for (let i = 0; i < edgeSeq.length; i++) {
      const [a, b] = [coords[i]!, coords[i + 1]!], piece = Math.hypot(b[0] - a[0], b[1] - a[1]);
      way += piece;
      busy += piece * (road.sides?.[edgeSeq[i]!] === "1" ? road.sideShare ?? 1 : 1);
    }
    const stops: RouteSignalStop[] = [];
    for (let i = 0; i < nodeSeq.length; i++) {
      const sigIdx = road.signalNodes?.[nodeSeq[i]!];
      const dist = curve.nodeDist[i] ?? 0;
      if (sigIdx !== undefined && dist > 2.5) stops.push({ dist, signalIdx: sigIdx });
    }
    routes.push({
      index: routes.length,
      points: curve.points,
      cumLen: curve.cumLen,
      headings: curve.headings,
      length: curve.length,
      busy: curve.length * busy / Math.max(1e-6, way),
      minX: curve.minX,
      maxX: curve.maxX,
      minZ: curve.minZ,
      maxZ: curve.maxZ,
      signals: stops,
    });
    totalLength += curve.length;
  };

  const traceEdge = (startEdge: number): void => {
    used[startEdge] = 1;
    const seq = [edgeFrom[startEdge]!, edgeTo[startEdge]!];
    const edges = [startEdge];
    const visitedNodes = new Set<number>(seq);
    let prevNode = seq[0]!, curNode = seq[1]!;
    for (let hop = 0; hop < 80; hop++) {
      const outs = outEdges[curNode]!;
      const px = rawNodes[prevNode * 2]!, pz = rawNodes[prevNode * 2 + 1]!;
      const cx = rawNodes[curNode * 2]!, cz = rawNodes[curNode * 2 + 1]!;
      const h1 = Math.atan2(cz - pz, cx - px);
      let bestEdge = -1, bestDot = -0.25;
      for (const e of outs) {
        if (used[e]) continue;
        const nxt = edgeTo[e]!;
        if (nxt === prevNode) continue;
        const nx = rawNodes[nxt * 2]!, nz = rawNodes[nxt * 2 + 1]!;
        const dot = Math.cos(Math.atan2(nz - cz, nx - cx) - h1);
        if (dot > bestDot) { bestDot = dot; bestEdge = e; }
      }
      if (bestEdge < 0) break;
      const nxt = edgeTo[bestEdge]!;
      used[bestEdge] = 1;
      seq.push(nxt);
      edges.push(bestEdge);
      if (visitedNodes.has(nxt)) break;
      visitedNodes.add(nxt);
      prevNode = curNode;
      curNode = nxt;
    }
    pushRoute(seq, edges);
  };

  // Trace from junctions/terminals first so long arterial chains form cleanly, then remaining loops.
  for (let e = 0; e < edgeCount; e++) {
    if (used[e]) continue;
    const f = edgeFrom[e]!;
    if (inDeg[f]! !== 1 || outEdges[f]!.length !== 1) traceEdge(e);
  }
  for (let e = 0; e < edgeCount; e++) {
    if (!used[e]) traceEdge(e);
  }
  return { routes, totalLength };
}

/**
 * A stateless, continuous position along `route` that brakes into a queue at red signals (`waiting: true`) and leaves
 * on green car by car (street-signal-queue.ts). `density` is the route's flow vehicles per unit of length.
 */
export function signalControlledDistance(
  rawDist: number,
  route: ViewRoadRoute,
  signals: readonly RoadSignalTiming[],
  renderTick: number,
  speed: number,
  scale: number,
  density = 0,
  tickSeconds = 1,
): { dist: number; waiting: boolean } {
  return queuedDistance(rawDist, route, signals, renderTick, speed, scale, density, tickSeconds);
}

/** Samples world XZ position and C1-smooth heading along a directed road route. */
export function sampleRoadRoute(
  route: ViewRoadRoute,
  distance: number,
  driveSide: RoadDriveSide,
  scale: number,
): [x: number, y: number, z: number, heading: number] {
  if (route.headings && route.headings.length === route.cumLen.length) {
    return sampleSmoothedLaneCurve(route.points, route.cumLen, route.headings, distance);
  }
  const { points, cumLen } = route;
  let lo = 0, hi = cumLen.length - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >>> 1;
    if (cumLen[mid]! <= distance) lo = mid;
    else hi = mid - 1;
  }
  const d0 = cumLen[lo]!, d1 = cumLen[lo + 1]!;
  const t = Math.max(0, Math.min(1, (distance - d0) / Math.max(1e-6, d1 - d0)));
  const ax = points[lo * 2]!, az = points[lo * 2 + 1]!;
  const bx = points[(lo + 1) * 2]!, bz = points[(lo + 1) * 2 + 1]!;
  const dx = bx - ax, dz = bz - az;
  const heading = Math.atan2(dz, dx);
  const [lx, lz] = laneOffsetXZ(heading, driveSide, scale);
  return [ax + dx * t + lx, ROAD_Y, az + dz * t + lz, heading];
}

// The last split of a count over each route list, so a frame only works one out when the count changes.
const lastCounts = new WeakMap<readonly ViewRoadRoute[], Map<string, Int32Array>>();

// Splits `count` vehicles over the routes in proportion to their length, or to how busy they are, by largest remainder.
export function routeCounts(routes: readonly ViewRoadRoute[], totalLength: number, count: number, by: "length" | "busy" = "length"): Int32Array {
  let known = lastCounts.get(routes);
  if (!known) lastCounts.set(routes, (known = new Map()));
  const key = `${by}|${totalLength}|${count}`;
  const cached = known.get(key);
  if (cached) return cached;
  const counts = new Int32Array(routes.length);
  const remainders: { idx: number; frac: number }[] = [];
  let assigned = 0;
  for (let r = 0; r < routes.length; r++) {
    const expected = (count * routes[r]![by]) / totalLength;
    const whole = Math.floor(expected);
    counts[r] = whole;
    assigned += whole;
    remainders.push({ idx: r, frac: expected - whole });
  }
  const left = count - assigned;
  if (left > 0) {
    remainders.sort((a, b) => b.frac - a.frac || a.idx - b.idx);
    for (let i = 0; i < left && i < remainders.length; i++) counts[remainders[i]!.idx]!++;
  }
  // Three modes each keep their current split, those of the through traffic lately and a few recent ones.
  if (known.size >= 96) known.delete(known.keys().next().value!);
  known.set(key, counts);
  return counts;
}

/** The through traffic of a moment: the session's tick, and how many ticks of the road's clock (street-road-clock.ts) go by in one of it. */
export interface ThroughDrive { readonly flow: ThroughFlow; readonly tick: number; readonly pace: number }
/** Through vehicles take their slots on a road from this one on, clear of those of the residents. */
const THROUGH_SLOTS = 10_000;

const MODE_SPEED_FACTOR: Readonly<Record<"car" | "van" | "taxi", number>> = {
  car: 5.2,
  van: 4.5,
  taxi: 5.5,
};

/** Where the first slot of a route's flow vehicles of one kind lies (0 to 1) and the pace they share, units a tick. */
export function flowPace(seed: string, route: ViewRoadRoute, mode: (typeof ROAD_FLOW_MODES)[number], scale: number): { basePhase: number; speed: number } {
  const rand = seededRng(mixSeed(hashString(seed || "noopolis"), route.index, ROAD_FLOW_MODES.indexOf(mode) + 11)), basePhase = rand();
  return { basePhase, speed: MODE_SPEED_FACTOR[mode] * scale * (0.9 + rand() * 0.2) };
}

/**
 * Places unrecorded moving cohort road vehicles strictly from the session's `flows.byProfile` counts
 * minus already-recorded moving vehicles, along the session's directed road routes with live signal queuing.
 */
export function visibleFlowVehicles(
  routes: readonly ViewRoadRoute[],
  totalLength: number,
  signals: readonly RoadSignalTiming[],
  driveSide: RoadDriveSide,
  flowsByProfile: Readonly<Record<string, number>> | undefined,
  recordedByMode: Readonly<Record<string, number>>,
  bounds: readonly [number, number, number, number],
  renderTick: number,
  scale: number,
  architecture: string,
  seed: string,
  accept?: (x: number, z: number, heading: number, mode: "car" | "van" | "taxi") => boolean,
  tickSeconds = 1,
  through?: ThroughDrive,
  drivers?: RoadDrivers,
): FlowVehiclePose[] {
  if (!(flowsByProfile || through) || !routes.length || totalLength <= 0) return [];
  const [minX, maxX, minZ, maxZ] = bounds;
  const out: FlowVehiclePose[] = [];
  // How tightly a queue packs follows how many flow vehicles of every kind share the route.
  const modeCounts = ROAD_FLOW_MODES.map((mode) => {
    const unrecorded = Math.max(0, Math.round(flowsByProfile?.[mode] ?? 0) - (recordedByMode[mode] ?? 0));
    return unrecorded > 0 ? routeCounts(routes, totalLength, unrecorded) : null;
  });
  const busy = through ? routes.reduce((sum, route) => sum + route.busy, 0) : 0;
  const passing = ROAD_FLOW_MODES.map((mode) => through && throughRoads(through.flow, mode, (count) => routeCounts(routes, busy, count, "busy")));
  const passingNow = passing.map((roads) => roads?.since(Infinity));
  const metre = worldUnitsPerMeter(scale), lengths = ROAD_FLOW_MODES.map((mode) => VEHICLE_SIZES[mode === "car" ? "sedan" : mode].length * metre);

  for (let mIdx = 0; mIdx < ROAD_FLOW_MODES.length; mIdx++) {
    const mode = ROAD_FLOW_MODES[mIdx]!;
    const counts = modeCounts[mIdx], passers = passing[mIdx];
    if (!counts && !passers) continue;

    for (let r = 0; r < routes.length; r++) {
      const residents = counts?.[r] ?? 0, count = residents + (passers?.most[r] ?? 0);
      if (count <= 0) continue;
      const route = routes[r]!;
      if (route.maxX < minX - 6 || route.minX > maxX + 6 || route.maxZ < minZ - 6 || route.minZ > maxZ + 6) continue;
      const { basePhase, speed } = flowPace(seed, route, mode, scale);
      const density = modeCounts.reduce((n, c, m) => n + (c?.[r] ?? 0) + (passingNow[m]?.[r] ?? 0), 0) / route.length;
      for (let n = 0; n < count; n++) {
        const passer = n - residents, k = passer < 0 ? n : THROUGH_SLOTS + passer;
        // Each vehicle keeps its own slot whatever the count: the golden-ratio sequence spreads any number of
        // slots nearly evenly, so a vehicle joining or leaving the flow never moves the others along the road.
        const baseRaw = flowSlot(basePhase, k) * route.length + renderTick * speed;
        const { dist: baseDist, waiting } = signalControlledDistance(baseRaw, route, signals, renderTick, speed, scale, density, tickSeconds);
        const id = `flow/${mode}/${route.index}/${k}`, at = (d: number) => sampleRoadRoute(route, d, driveSide, scale);
        const drive: Drive | undefined = drivers && { id, place: baseDist, length: route.length, pace: speed, long: lengths[mIdx]!, metre, tickSeconds, at, red: (d) => redAhead(route, signals, d, renderTick, scale) };
        let car = drive && drivers!.drive(drive);
        if (passer >= 0) {
          // The way it has come on its road, held at a signal over the start of the next round or not, or a round behind its place.
          const slotAt = wrap(baseRaw, route.length), come = slotAt + (baseDist > slotAt + 1e-3 || (car && !car.hidden && car.dist > baseDist + route.length / 10) ? route.length : 0);
          if (passer >= passers!.since(through!.tick - come / speed / through!.pace)[r]!) continue;
        }
        const attempts = accept && !car ? 16 : 1;
        for (let attempt = 0; attempt < attempts; attempt++) {
          const dist = car ? car.dist : attempt === 0 ? baseDist : wrap(baseDist - attempt * 3.6 * scale, route.length);
          const [x, y, z, heading] = at(dist);
          if (x < minX || x > maxX || z < minZ || z > maxZ) { if (attempt === 0) break; continue; }
          if (!car && ((drivers && !drivers.free(x, z, lengths[mIdx]!)) || (accept && !accept(x, z, heading, mode)))) {
            if (drive && attempt === attempts - 1) drivers!.enter(drive, 0, true); // no room: it comes with its next round
            continue;
          }
          car ??= drive && drivers!.enter(drive, dist, false);
          if (car?.hidden) break;
          const stands = car ? car.speed < .05 * speed : waiting, alpha = routeEndFade(route, dist, speed);
          if (alpha <= 0) break;
          const driven = car && { ...car }, back = wrap(baseDist - dist + route.length / 2, route.length) - route.length / 2, slot = flowSlot(basePhase, k) * route.length;
          // Its distance rolled at any tick, unwrapped so the wheels never jump where a closed route starts again.
          const travelAt = (tick: number): number => {
            if (driven) { const ago = tick - renderTick; return driven.travel + driven.speed * ago + driven.accel * ago * Math.max(0, ago) / 2; }
            const raw = slot + tick * speed, held = signalControlledDistance(raw, route, signals, tick, speed, scale, density, tickSeconds).dist;
            return raw - (wrap(raw - held + route.length / 2, route.length) - route.length / 2) - back;
          };
          const headingAt = (travel: number): number => sampleRoadRoute(route, wrap(travel, route.length), driveSide, scale)[3];
          out.push({
            id,
            vehicleId: id,
            mode,
            at: [x, y, z],
            heading,
            scale,
            moving: !stands,
            waiting: stands,
            architecture,
            ...(alpha < 1 && { alpha }),
            motion: () => routeMotion(travelAt, headingAt, { tick: renderTick, tickSeconds, metre }, stands),
          });
          break;
        }
      }
    }
  }
  return out;
}
