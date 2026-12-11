import { modeSpeedUnitsPerSecond } from "@noopolis/model";
import { pedestrianDiameter } from "../../../shared/layout/index.ts";

export type Point3 = [number, number, number];
export type Pose = number[];
export type WalkLink = [number, number, string?, { lanes?: number; width?: number }?];
export type GateMark = [number, number];

export interface WalkNavigation {
  nodes: Pose[];
  links: WalkLink[];
  single_file?: string[];
  foot_clearance?: Record<number, number>;
}

export interface LiftLegMeta {
  building: string;
  id: string;
  fromFloor: number;
  toFloor: number;
  rideSeconds: number;
  capacity?: number | undefined;
  stops?: readonly { floor: number; at: number[]; rideSeconds: number }[] | undefined;
}

export interface WalkLeg {
  from: number[];
  to: number[];
  length: number;
  fromScale?: number | undefined;
  toScale?: number | undefined;
  single?: string | undefined;
  section?: string;
  rideSeconds?: number | undefined;
  capacity?: number | undefined;
  lift?: LiftLegMeta | undefined;
}

interface IndoorPoint {
  at: number[];
  floor?: unknown;
  surface?: string;
  scale?: number;
  opening?: number[];
  facadeOpening?: number[];
}

interface IndoorLeg {
  a: IndoorPoint;
  b: IndoorPoint;
  span: number;
  rideSeconds?: number | undefined;
  capacity?: number | undefined;
  liftId?: string | undefined;
  liftStops?: readonly { floor: number; at: number[]; rideSeconds: number }[] | undefined;
}

export interface WalkAnchor {
  siteId?: string;
  parkPath?: WalkLeg[];
  indoor?: (from: WalkAnchor | undefined, to: WalkAnchor | undefined) => { legs: IndoorLeg[] };
  inside: { id: string };
}

export interface PedestrianGraph {
  gates: (legs: WalkLeg[], from: number, to: number) => GateMark[];
  index: (at: number[], scale?: number) => number;
  remember: (via?: GateMark[]) => void;
  matches: (id: number, at: number[]) => boolean;
  finish: () => void;
}

export interface ParkingSlot {
  distance?: number;
  path?: { legs: WalkLeg[] };
}

const round = (n: number, scale: number) => Math.round(n * scale) / scale;
const roundProgress = (n: number, min = -1, max = Infinity): number => {
  const r = (scale: number) => (n > 0.5 ? round(1 - round(1 - n, scale), scale) : round(n, scale));
  for (const scale of [1e3, 1e4, 1e5, 1e6]) {
    const p = r(scale);
    if (p > min && p < max) return p;
  }
  return r(1e8);
};
const pointKey = (p: number[]) => p.slice(0, 3).map(n => Math.round(n * 1e3)).join("/");
const between = (a: number[], b: number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

// Interior floors can share X/Z while differing in height. Only known foot
// gates may join the street: a coincident vehicle node belongs to another lane.
export function pedestrianGraph(navigation: WalkNavigation, streetScale: number): PedestrianGraph {
  const { nodes, links } = navigation;
  const points = new Map<string, number>();
  const connected = new Map<string, WalkLink>(links.map(edge => [edge[0] + "/" + edge[1], edge]));
  const single = new Set<string>(navigation.single_file || []);
  // Footbridge steps are as wide as the deck, so people pass each other there.
  // Making them single file turned each bridge mouth into a two-way deadlock.
  for (const [a, b, section] of links) if (section?.startsWith("walk/")) {
    points.set(pointKey(nodes[a]!), a);
    points.set(pointKey(nodes[b]!), b);
  }
  const clearances: Record<number, number> = {};
  function index(at: number[], scale?: number): number {
    const key = pointKey(at);
    if (!points.has(key)) {
      points.set(key, nodes.length);
      nodes.push([...at.slice(0, 3).map(n => round(n, 1e3)), 0]);
    }
    const id = points.get(key)!;
    if (scale !== undefined && scale > 0 && scale < streetScale) clearances[id] = round(pedestrianDiameter * scale, 1e4);
    return id;
  }
  function join(a: number, b: number, leg: WalkLeg) {
    if (a === b) return;
    const section = leg.single || leg.section;
    for (const [from, to] of [[a, b], [b, a]] as [number, number][]) {
      const pair = from + "/" + to;
      let edge = connected.get(pair);
      if (!edge) {
        edge = section ? [from, to, section] : [from, to];
        connected.set(pair, edge);
        links.push(edge);
      } else if (!edge[2] && leg.single) edge[2] = leg.single;
      if (leg.single && edge[2] === leg.single) single.add(leg.single);
    }
  }
  function gates(legs: WalkLeg[], from: number, to: number): GateMark[] {
    if (!legs.length || from >= to) return [];
    const hasLift = legs.some((leg) => leg.rideSeconds !== undefined && leg.rideSeconds > 0);
    const walkSpeed = hasLift ? modeSpeedUnitsPerSecond("walk", streetScale) : 1;
    const weightOf = (leg: WalkLeg): number => hasLift ? (leg.rideSeconds ?? leg.length / walkSpeed) : leg.length;
    const length = legs.reduce((sum, leg) => sum + weightOf(leg), 0);
    let previous = index(legs[0]!.from, legs[0]!.fromScale), distance = 0;
    // The first gate joins a course at `from` exactly: rounding it down would let the next gate fall behind the join.
    const via: GateMark[] = [[from, previous]];
    for (const [i, leg] of legs.entries()) {
      distance += weightOf(leg);
      const next = index(leg.to, leg.toScale);
      const progress = roundProgress(from + distance / length * (to - from), via.at(-1)![0], i + 1 < legs.length && to < 1 ? to : Infinity);
      if (next === previous || progress <= via.at(-1)![0]) continue;
      join(previous, next, leg);
      via.push([progress, next]);
      previous = next;
    }
    return via;
  }
  return {
    gates,
    index,
    remember(via?: GateMark[]) { for (const [, id] of via || []) points.set(pointKey(nodes[id]!), id); },
    matches(id: number, at: number[]) { return between(nodes[id]!, at) < .001; },
    finish() {
      if (single.size) navigation.single_file = [...single].sort();
      if (Object.keys(clearances).length) navigation.foot_clearance = clearances;
    },
  };
}

export function indoorEdges(from?: WalkAnchor, to?: WalkAnchor): WalkLeg[] {
  const anchor = from || to;
  if (anchor?.parkPath) {
    const section = anchor.siteId ? "walk/park-path/" + anchor.siteId : undefined;
    const tag = (leg: WalkLeg): WalkLeg => leg.section || !section ? leg : { ...leg, section };
    return from
      ? [...anchor.parkPath].reverse().map(leg => tag({ ...leg, from: leg.to, to: leg.from }))
      : anchor.parkPath.map(tag);
  }
  if (!anchor?.indoor) return [];
  const building = anchor.inside.id;
  return anchor.indoor(from, to).legs.map(({ a, b, span, rideSeconds, capacity, liftId, liftStops }) => {
    let single: string | undefined;
    const isLift = a.surface === "lift" && b.surface === "lift" && rideSeconds !== undefined;
    // A stairwell's flights and half landing are one single-file passage, as a straight flight is.
    const climbing = a.floor !== b.floor || [a.surface, b.surface].some((s) => s === "stair-aisle" || s === "flight");
    if (!isLift && climbing)
      single = "walk/stairs/" + building;
    else if ((a.opening && b.surface === "hall") || (b.opening && a.surface === "hall"))
      single = "walk/door/" + building + "/" + pointKey((a.opening || b.opening)!);
    else if (a.surface === "threshold" && b.surface === "threshold" && (a.facadeOpening || b.facadeOpening))
      single = "walk/threshold/" + building + "/" + pointKey((a.facadeOpening || b.facadeOpening)!);
    const lift: LiftLegMeta | undefined = isLift && typeof a.floor === "number" && typeof b.floor === "number"
      ? {
        building, id: liftId ?? "lift", fromFloor: a.floor, toFloor: b.floor, rideSeconds,
        ...(capacity !== undefined && { capacity }), ...(liftStops && { stops: liftStops }),
      }
      : undefined;
    return {
      from: a.at, to: b.at, fromScale: a.scale, toScale: b.scale, length: span,
      ...(single && { single }),
      ...(rideSeconds !== undefined && { rideSeconds }),
      ...(capacity !== undefined && { capacity }),
      ...(lift && { lift }),
    };
  });
}

export function extendWalk(graph: PedestrianGraph, source?: GateMark[], before?: WalkLeg[], after?: WalkLeg[]): GateMark[] {
  if (!source?.length) return [];
  graph.remember(source);
  const [start, first] = source[0]!, [end, last] = source.at(-1)!;
  const entrance = start > 0 && before?.length && graph.matches(first, before.at(-1)!.to)
    ? graph.gates(before, 0, start) : [];
  const exit = end < 1 && after?.length && graph.matches(last, after[0]!.from)
    ? graph.gates(after, end, 1) : [];
  return [...entrance.slice(0, -1), ...source, ...exit.slice(1)];
}

export const reverseWalkingGates = (via: GateMark[]): GateMark[] =>
  via.slice().reverse().map(([p, node]): GateMark => [round(1 - p, 1e8), node]);

// The passenger can turn onto the waiting area at any shared junction.
// Walking all the way to the vehicle door first would obstruct people leaving.
export function platformWalk(graph: PedestrianGraph, via: GateMark[], slot: ParkingSlot | undefined, mainLength: number, entering?: boolean): GateMark[] {
  if (!slot?.distance || !slot.path || !via.length || !(mainLength > 0)) return via;
  const lastId = (entering ? via.at(-1) : via[0])![1];
  graph.remember(via);
  if (!graph.matches(lastId, slot.path.legs[0]!.from)) return via;
  const segments: WalkLeg[] = [];
  let left = slot.distance;
  for (const leg of slot.path.legs) {
    if (left <= .000001) break;
    const length = Math.min(left, leg.length);
    const to = left >= leg.length ? leg.to : leg.from.map((n, i) => n + (leg.to[i]! - n) * length / leg.length);
    segments.push({ from: leg.from, to, length });
    left -= length;
  }
  if (!segments.length) return via;
  const main = entering ? via : reverseWalkingGates(via), branch = graph.gates(segments, 0, 1);
  const mainIndices = new Map<number, number>();
  main.forEach(([, node], i) => { if (!mainIndices.has(node)) mainIndices.set(node, i); });
  let length = Infinity, turn = 0, join = 0;
  for (const [j, [p, node]] of branch.entries()) {
    const i = mainIndices.get(node);
    if (i === undefined) continue;
    const distance = main[i]![0] * mainLength + (1 - p) * slot.distance;
    if (distance < length) { length = distance; turn = i; join = j; }
  }
  if (!Number.isFinite(length) || length <= .000001) return via;
  const trunk = main[turn]![0] * mainLength;
  const slotDistance = slot.distance;
  const raw: GateMark[] = [
    ...main.slice(0, turn + 1).map(([p, n]): GateMark => [p * mainLength / length, n]),
    ...branch.slice(join + 1).map(([p, node]): GateMark => [(trunk + (p - branch[join]![0]) * slotDistance) / length, node]),
  ];
  const joined: GateMark[] = [];
  for (let i = 0; i < raw.length; i++) {
    const [p, node] = raw[i]!;
    const next = i + 1 < raw.length ? raw[i + 1]![0] : Infinity;
    joined.push([roundProgress(p, joined.at(-1)?.[0] ?? -1, next), node]);
  }
  return entering ? joined : reverseWalkingGates(joined);
}
