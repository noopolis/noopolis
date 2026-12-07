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

// Each rider peels off the door axis onto a private lane. The sideways step is behind
// every waiting spot, and the spot itself is never on the axis another rider walks.
const LOBBY_COLS = 4;
function withLobbySlot(legs: WalkLeg[], slotIndex: number, streetScale: number): WalkLeg[] {
  if (!legs.length) return legs;
  const end = legs.at(-1)!.to;
  const prev = legs.at(-1)!.from;
  let dx = (end[0] ?? 0) - (prev[0] ?? 0), dz = (end[2] ?? 0) - (prev[2] ?? 0);
  let along = Math.hypot(dx, dz);
  if (along < 1e-4) { dx = 0; dz = 1; along = 1; }
  const pack = pedestrianDiameter * streetScale * 1.5;
  const col = slotIndex % LOBBY_COLS;
  const row = Math.floor(slotIndex / LOBBY_COLS);
  const lateral = (col - (LOBBY_COLS - 1) / 2) * pack;
  const ux = dx / along, uz = dz / along;
  const px = -uz, pz = ux;
  const at = (behind: number, side: number): number[] => [
    (end[0] ?? 0) - ux * behind + px * side, end[1] ?? 0, (end[2] ?? 0) - uz * behind + pz * side,
  ];
  const waitDepth = pack * (1.2 + row * 2.4);
  const backDepth = waitDepth + pack;
  const waitAt = at(waitDepth, lateral);
  const rear = at(backDepth, lateral);
  const stem = at(backDepth, 0);
  const dist = (p: number[]) => Math.hypot((p[0] ?? 0) - (end[0] ?? 0), (p[2] ?? 0) - (end[2] ?? 0));
  let keep = legs.length - 1;
  while (keep > 0 && dist(legs[keep]!.from) < backDepth) keep--;
  const branch = legs[keep] ?? legs[0]!;
  const from = branch.from;
  const span = Math.max(dist(from), 1e-4);
  const t = Math.min(1, backDepth / span);
  const cut = [0, 1, 2].map((i) => (end[i] ?? 0) + ((from[i] ?? 0) - (end[i] ?? 0)) * t);
  // The cut stays on the incoming leg. Only then do we step onto the axis, so the
  // path never chords across a spot that is already taken.
  const hop = (a: number[], b: number[]) => Math.hypot((b[0] ?? 0) - (a[0] ?? 0), (b[1] ?? 0) - (a[1] ?? 0), (b[2] ?? 0) - (a[2] ?? 0));
  const leg = (a: number[], b: number[]): WalkLeg => ({ ...branch, single: undefined, from: a, to: b, length: Math.max(hop(a, b), 0.01) });
  return [...legs.slice(0, keep), { ...branch, single: undefined, to: cut, length: hop(from, cut) }, leg(cut, stem), leg(stem, rear), leg(rear, waitAt)];
}

function ensureLiftService(
  world: LiftServiceWorld, leg: WalkLeg, lift: LiftLegMeta, tickSeconds: number, streetScale: number,
): { serviceId: string; travelTicks: number } {
  const serviceId = liftServiceId(lift.building, lift.id);
  const bodyId = liftBodyId(lift.building, lift.id);
  const poseOf = (at: readonly number[]): number[] => [r4(at[0] ?? 0), r4(at[1] ?? 0), r4(at[2] ?? 0), 0];
  // A coarse city tick samples a hop once, at halfway. Reach the deck before that sample.
  const hop = (from: number[], to: number[]): number[][] => [[0, ...from], [0.4, ...to], [1, ...to]];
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
          path: hop(poseOf(stop.at), poseOf(next.at)),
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
          { id: liftStopId(lowFloor), dwell_ticks: DEFAULT_DWELL_TICKS, travel_ticks: travelTicks, path: hop(lowPose, highPose) },
          { id: liftStopId(highFloor), dwell_ticks: DEFAULT_DWELL_TICKS, travel_ticks: travelTicks, path: hop(highPose, lowPose) },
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
  const probeToLegs = sameBuilding ? [] : indoorEdges(undefined, probeTo);
  const sameIdx = probeSame.findIndex(l => l.lift);
  const toIdx = probeToLegs.findIndex(l => l.lift);
  // A ride is the lift that reaches the destination. Leaving a tower on foot must not turn the next visit into a lift ride.
  const liftLeg = sameIdx >= 0 ? probeSame[sameIdx] : toIdx >= 0 ? probeToLegs[toIdx] : undefined;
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
      const raw = idx >= 0 ? legs.slice(0, idx) : legs;
      const before = idx >= 0 ? withLobbySlot(raw, slot, streetScale) : raw;
      const after = idx >= 0 ? legs.slice(idx + 1) : [];
      access = joinSegment(graph, navigation, undefined, before, []);
      exit = joinSegment(graph, navigation, undefined, [], after);
    } else {
      const fLegs = indoorEdges(from), tLegs = indoorEdges(undefined, to), idx = tLegs.findIndex(l => l.lift);
      const raw = idx >= 0 ? tLegs.slice(0, idx) : tLegs;
      const beforeLift = idx >= 0 ? withLobbySlot(raw, slot, streetScale) : raw;
      const afterLift = idx >= 0 ? tLegs.slice(idx + 1) : [];
      access = joinSegment(graph, navigation, outdoorVia, fLegs, beforeLift);
      exit = joinSegment(graph, navigation, undefined, [], afterLift);
    }
    // The probe compiles every resident, so a late slot's spur is long. Keep that length
    // in the departure budget: the ride itself uses a short spur, and the spare time is
    // what lets the same party arrive together once the city is in the way.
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
