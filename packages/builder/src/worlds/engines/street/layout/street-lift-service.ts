import { modeSpeedUnitsPerSecond } from "@noopolis/model";
import { pedestrianDiameter } from "../../../shared/layout/indoor-walk.ts";
import { extendWalk, indoorEdges } from "./indoor-navigation.ts";
import type { GateMark, LiftLegMeta, PedestrianGraph, WalkAnchor, WalkLeg, WalkNavigation } from "./indoor-navigation.ts";
import type { WorldRoute } from "../../../shared/layout/street-walk-routes.ts";

const LIFT_PREFIX = "lift/";
const STOP_PREFIX = "floor-";
const DEFAULT_DWELL_TICKS = 2;

const r4 = (n: number): number => Math.round(n * 1e4) / 1e4;
const r8 = (n: number): number => Math.round(n * 1e8) / 1e8;

export interface LiftServiceWorld {
  services?: Record<string, {
    mode: string;
    capacity?: number | undefined;
    stops: { id: string; dwell_ticks?: number; travel_ticks?: number; path: number[][] }[];
    [key: string]: unknown;
  }> | undefined;
  bodies?: Record<string, {
    service?: { line?: string; start?: string } | undefined;
    at?: number[] | undefined;
    size?: number[] | undefined;
    [key: string]: unknown;
  }> | undefined;
}

export const liftServiceId = (building: string, liftId: string): string => LIFT_PREFIX + building + "/" + liftId;
export const liftBodyId = (building: string, liftId: string): string => "lift-" + building + "-" + liftId;
export const liftStopId = (floor: number): string => STOP_PREFIX + floor;

export function parseLiftService(serviceId: string | undefined): { building: string; liftId: string } | undefined {
  if (!serviceId?.startsWith(LIFT_PREFIX)) return undefined;
  const rest = serviceId.slice(LIFT_PREFIX.length);
  const slash = rest.indexOf("/");
  if (slash <= 0 || slash === rest.length - 1) return undefined;
  return { building: rest.slice(0, slash), liftId: rest.slice(slash + 1) };
}

export function parseLiftStopFloor(stopId: string | undefined): number | undefined {
  if (!stopId?.startsWith(STOP_PREFIX)) return undefined;
  const floor = Number(stopId.slice(STOP_PREFIX.length));
  return Number.isInteger(floor) && floor >= 0 ? floor : undefined;
}

const legsLength = (legs: readonly WalkLeg[]): number => legs.reduce((sum, leg) => sum + leg.length, 0);

function viaLength(via: readonly GateMark[], nodes: readonly number[][]): number {
  let total = 0;
  for (let i = 1; i < via.length; i++) {
    const a = nodes[via[i - 1]![1]], b = nodes[via[i]![1]];
    if (a && b) total += Math.hypot((b[0] ?? 0) - (a[0] ?? 0), (b[1] ?? 0) - (a[1] ?? 0), (b[2] ?? 0) - (a[2] ?? 0));
  }
  return total;
}

function remapVia(via: readonly GateMark[], toStart: number, toEnd: number): GateMark[] {
  if (via.length < 2) return [];
  const origStart = via[0]![0], origEnd = via.at(-1)![0], span = origEnd - origStart;
  return via.map(([p, node], i): GateMark => {
    const t = i === 0 ? 0 : i === via.length - 1 ? 1 : span > 0 ? (p - origStart) / span : i / (via.length - 1);
    return [r8(toStart + t * (toEnd - toStart)), node];
  });
}

// Fans waiting riders across an open arc in front of the lift doors so every arriving rider has an
// unobstructed approach from the lobby entry and reaches stage "waiting" without blocking behind others.
function withLobbySlot(legs: WalkLeg[], slotIndex: number, streetScale: number): WalkLeg[] {
  if (!legs.length) return legs;
  const start = legs[0]!.from, end = legs.at(-1)!.to;
  const dx = (end[0] ?? 0) - (start[0] ?? 0), dz = (end[2] ?? 0) - (start[2] ?? 0);
  const totalLen = Math.hypot(dx, dz);
  if (totalLen < 1e-4) return legs;
  const spacing = pedestrianDiameter * streetScale * 1.45;
  const perArc = Math.max(5, Math.min(14, Math.floor(totalLen * 1.2 / spacing) | 1));
  const row = Math.floor(slotIndex / perArc);
  const rank = slotIndex % perArc;
  // Spiral outward from centre: 0, -1, +1, -2, +2, ... so small queues cluster near the lift doors.
  const signed = rank === 0 ? 0 : (rank % 2 === 1 ? -1 : 1) * Math.ceil(rank / 2);
  const lateral = signed * spacing;
  const back = Math.min(totalLen * .5, row * spacing * 1.3 + Math.abs(signed) * spacing * .12);
  const ux = dx / totalLen, uz = dz / totalLen;
  const waitAt = [
    (end[0] ?? 0) - ux * back - uz * lateral,
    end[1] ?? 0,
    (end[2] ?? 0) - uz * back + ux * lateral,
  ];
  let keep = legs.length - 1;
  while (keep > 1) {
    const pt = legs[keep]!.from;
    const dist = Math.hypot((pt[0] ?? 0) - (end[0] ?? 0), (pt[2] ?? 0) - (end[2] ?? 0));
    if (dist > back + spacing * 1.6) break;
    keep--;
  }
  const branch = legs[keep]!;
  const legLen = Math.hypot(waitAt[0]! - (branch.from[0] ?? 0), waitAt[1]! - (branch.from[1] ?? 0), waitAt[2]! - (branch.from[2] ?? 0));
  if (legLen < 1e-4) return legs;
  return [...legs.slice(0, keep), { ...branch, single: undefined, to: waitAt, length: legLen }];
}

function ensureLiftService(
  world: LiftServiceWorld, leg: WalkLeg, lift: LiftLegMeta, tickSeconds: number, streetScale: number,
): { serviceId: string; travelTicks: number } {
  const serviceId = liftServiceId(lift.building, lift.id);
  const bodyId = liftBodyId(lift.building, lift.id);
  const poseOf = (at: readonly number[]): number[] => [r4(at[0] ?? 0), r4(at[1] ?? 0), r4(at[2] ?? 0), 0];
  world.services ??= {};
  if (!world.services[serviceId]) {
    if (lift.stops && lift.stops.length > 2) {
      const ordered = [...lift.stops].sort((a, b) => a.floor - b.floor);
      const stops = ordered.map((stop, i) => {
        const next = ordered[(i + 1) % ordered.length]!;
        const spanSec = i + 1 < ordered.length ? stop.rideSeconds : stop.rideSeconds * (ordered.length - 1);
        const spanTicks = Math.max(1, Math.round(spanSec / tickSeconds));
        return {
          id: liftStopId(stop.floor),
          dwell_ticks: DEFAULT_DWELL_TICKS,
          travel_ticks: spanTicks,
          path: [[0, ...poseOf(stop.at)], [1, ...poseOf(next.at)]],
        };
      });
      world.services[serviceId] = { mode: "lift", ...(lift.capacity !== undefined && { capacity: lift.capacity }), stops };
    } else {
      const travelTicks = Math.max(1, Math.round(lift.rideSeconds / tickSeconds));
      const lowFloor = Math.min(lift.fromFloor, lift.toFloor);
      const highFloor = Math.max(lift.fromFloor, lift.toFloor);
      const lowPose = poseOf(lift.fromFloor < lift.toFloor ? leg.from : leg.to);
      const highPose = poseOf(lift.fromFloor < lift.toFloor ? leg.to : leg.from);
      world.services[serviceId] = {
        mode: "lift",
        ...(lift.capacity !== undefined && { capacity: lift.capacity }),
        stops: [
          { id: liftStopId(lowFloor), dwell_ticks: DEFAULT_DWELL_TICKS, travel_ticks: travelTicks, path: [[0, ...lowPose], [1, ...highPose]] },
          { id: liftStopId(highFloor), dwell_ticks: DEFAULT_DWELL_TICKS, travel_ticks: travelTicks, path: [[0, ...highPose], [1, ...lowPose]] },
        ],
      };
    }
  }
  const service = world.services[serviceId]!;
  const firstStop = service.stops[0]!;
  const lowPose = firstStop.path[0]!.slice(1);
  world.bodies ??= {};
  world.bodies[bodyId] ??= {
    service: { line: serviceId, start: firstStop.id },
    at: lowPose,
    size: [r4(1.15 * streetScale), r4(1.15 * streetScale), r4(1.85 * streetScale)],
  };
  const boardIdx = service.stops.findIndex((s) => s.id === liftStopId(lift.fromFloor));
  const alightIdx = service.stops.findIndex((s) => s.id === liftStopId(lift.toFloor));
  let travelTicks = Math.max(1, Math.round(lift.rideSeconds / tickSeconds));
  if (boardIdx >= 0 && alightIdx >= 0 && boardIdx !== alightIdx) {
    let sum = 0;
    for (let i = boardIdx; i !== alightIdx; i = (i + 1) % service.stops.length) {
      const st = service.stops[i]!;
      sum += st.travel_ticks ?? 1;
      if (i !== boardIdx) sum += st.dwell_ticks ?? 0;
    }
    travelTicks = Math.max(1, sum);
  }
  return { serviceId, travelTicks };
}

function joinSegment(
  graph: PedestrianGraph, navigation: WalkNavigation, outdoorVia: readonly GateMark[] | undefined,
  before: WalkLeg[], after: WalkLeg[],
): { via: GateMark[]; length: number } {
  const beforeLen = legsLength(before), afterLen = legsLength(after);
  if (!outdoorVia?.length) {
    const combined = [...before, ...after];
    return { via: combined.length ? graph.gates(combined, 0, 1) : [], length: beforeLen + afterLen };
  }
  const outLen = viaLength(outdoorVia, navigation.nodes);
  const total = beforeLen + outLen + afterLen;
  if (total <= 0) return { via: [], length: 0 };
  const a0 = beforeLen / total, a1 = (beforeLen + outLen) / total;
  const mapped = remapVia(outdoorVia, a0, a1);
  return { via: extendWalk(graph, mapped, before, after), length: total };
}

type Binding = { via: GateMark[]; by_agent?: Record<string, { via: GateMark[] }> };

function collectCourse(entries: { id: string; via: GateMark[] }[]): Binding | undefined {
  let primary: Binding | undefined, signature: string | undefined;
  for (const { id, via } of entries) {
    if (!via.length) continue;
    const binding = { via };
    if (!primary) {
      primary = binding;
      signature = JSON.stringify(binding);
    } else if (signature !== JSON.stringify(binding)) (primary.by_agent ??= {})[id] = binding;
  }
  return primary;
}

export interface LiftRouteContext {
  world: LiftServiceWorld;
  navigation: WalkNavigation;
  graph: PedestrianGraph;
  route: WorldRoute & { travel_ticks?: number };
  riders: Iterable<string>;
  place: (key: string, id: string) => WalkAnchor | undefined;
  tickSeconds: number;
  streetScale: number;
  lobbySlots: Map<string, number>;
}

/**
 * Converts a walking route that traverses a building lift into a Simfile scheduled service ride
 * with real capacity enforcement, lobby waiting, and ride duration. Returns false if no lift is crossed.
 */
export function bindLiftRoute(ctx: LiftRouteContext): boolean {
  const { world, navigation, graph, route, place, tickSeconds, streetScale, lobbySlots } = ctx;
  const riderList = [...ctx.riders].sort();
  if (!riderList.length) return false;
  const outdoorVia = Array.isArray(route.walk?.via) ? (route.walk.via as GateMark[]) : undefined;
  const walkSpeed = modeSpeedUnitsPerSecond("walk", streetScale);

  // Inspect the first rider to determine whether this route crosses a building lift.
  const probeFrom = place(route.from, riderList[0]!), probeTo = place(route.to, riderList[0]!);
  const sameBuilding = !!(probeFrom?.inside && probeFrom.inside.id === probeTo?.inside?.id);
  const probeSame = sameBuilding ? indoorEdges(probeFrom, probeTo) : [];
  const probeFromLegs = sameBuilding ? [] : indoorEdges(probeFrom);
  const probeToLegs = sameBuilding ? [] : indoorEdges(undefined, probeTo);
  const sameIdx = probeSame.findIndex(l => l.lift);
  const fromIdx = probeFromLegs.findIndex(l => l.lift);
  const toIdx = probeToLegs.findIndex(l => l.lift);
  const liftLeg = sameIdx >= 0 ? probeSame[sameIdx] : fromIdx >= 0 ? probeFromLegs[fromIdx] : toIdx >= 0 ? probeToLegs[toIdx] : undefined;
  if (!liftLeg?.lift) return false;

  const lift = liftLeg.lift;
  const { serviceId, travelTicks } = ensureLiftService(world, liftLeg, lift, tickSeconds, streetScale);
  const board = liftStopId(lift.fromFloor), alight = liftStopId(lift.toFloor);
  const slotKey = serviceId + "/" + board;

  const accessEntries: { id: string; via: GateMark[] }[] = [];
  const exitEntries: { id: string; via: GateMark[] }[] = [];
  let maxAccessLen = 0, maxExitLen = 0;

  for (const id of riderList) {
    const from = place(route.from, id), to = place(route.to, id);
    const slot = lobbySlots.get(slotKey) ?? 0;
    lobbySlots.set(slotKey, slot + 1);
    let access: { via: GateMark[]; length: number };
    let exit: { via: GateMark[]; length: number };
    if (sameBuilding) {
      const legs = indoorEdges(from, to), idx = legs.findIndex(l => l.lift);
      const before = idx >= 0 ? withLobbySlot(legs.slice(0, idx), slot, streetScale) : legs;
      const after = idx >= 0 ? legs.slice(idx + 1) : [];
      access = joinSegment(graph, navigation, undefined, before, []);
      exit = joinSegment(graph, navigation, undefined, [], after);
    } else if (fromIdx >= 0) {
      const fLegs = indoorEdges(from), idx = fLegs.findIndex(l => l.lift);
      const tLegs = indoorEdges(undefined, to);
      const before = idx >= 0 ? withLobbySlot(fLegs.slice(0, idx), slot, streetScale) : [];
      const afterLift = idx >= 0 ? fLegs.slice(idx + 1) : fLegs;
      access = joinSegment(graph, navigation, undefined, before, []);
      exit = joinSegment(graph, navigation, outdoorVia, afterLift, tLegs);
    } else {
      const fLegs = indoorEdges(from), tLegs = indoorEdges(undefined, to), idx = tLegs.findIndex(l => l.lift);
      const beforeLift = idx >= 0 ? withLobbySlot(tLegs.slice(0, idx), slot, streetScale) : tLegs;
      const afterLift = idx >= 0 ? tLegs.slice(idx + 1) : [];
      access = joinSegment(graph, navigation, outdoorVia, fLegs, beforeLift);
      exit = joinSegment(graph, navigation, undefined, [], afterLift);
    }
    maxAccessLen = Math.max(maxAccessLen, access.length);
    maxExitLen = Math.max(maxExitLen, exit.length);
    accessEntries.push({ id, via: access.via });
    exitEntries.push({ id, via: exit.via });
  }

  const accessTicks = maxAccessLen > 0 ? Math.max(1, Math.round(maxAccessLen / walkSpeed / tickSeconds)) : 0;
  const exitTicks = maxExitLen > 0 ? Math.max(1, Math.round(maxExitLen / walkSpeed / tickSeconds)) : 0;
  const accessCourse = collectCourse(accessEntries);
  const exitCourse = collectCourse(exitEntries);

  delete route.walk;
  route.ride = {
    line: serviceId,
    board,
    alight,
    access_ticks: accessTicks,
    exit_ticks: exitTicks,
    ...(accessCourse && { access: accessCourse }),
    ...(exitCourse && { exit: exitCourse }),
  };
  route.travel_ticks = Math.max(1, accessTicks + travelTicks + exitTicks);
  return true;
}
