import { roundRoadTurns, sampleTurn } from "./street-turns.ts";
import type { Point3, RoadLeg, TurnPose } from "./street-turns.ts";

export type Point2 = [number, number];

export const boatHeight = .78;
export interface StreetAccess {
  modes?: readonly string[];
  bridgeClearance?: number;
  transfer?: "boarding" | "parking-access";
}

export interface StreetEdge extends StreetAccess { from: Point3; to: Point3; surface: string; length: number; section?: string | undefined }
// `index` numbers the graph's nodes in the order they were made, so a search keeps its costs in flat arrays.
export interface StreetNode { at: Point3; out: Map<StreetNode, StreetEdge>; index: number }

// An axis-aligned street segment: a vertical line runs along z at x = c, a horizontal one along x at z = c.
export interface StreetLine { vertical: boolean; c: number; lo: number; hi: number; surface: string }

export interface StreetPaths {
  distance(end: Point3): number;
  to(end: Point3): StreetEdge[] | null;
}

export interface SampledPose extends TurnPose {
  mode?: string | undefined;
  surface?: string | undefined;
  rideId?: string | undefined;
}
export interface DriveRange { start: number; end: number; entry: SampledPose; exit: SampledPose }
export interface SampledPath {
  legs: RoadLeg[];
  length: number;
  driveRange: DriveRange | null;
  atDistance(metres: number): SampledPose;
  at(progress: number): SampledPose;
}

// Nodes meet in the ground plane. Each point keeps the height of its sidewalk or road.
const keyOf = ([x, , z]: Point3) => Math.round(x * 10000) + "/" + Math.round(z * 10000);
const distance = (a: Point3, b: Point3) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);

export class StreetGraph {
  nodes: Map<string, StreetNode>;
  edges: StreetEdge[];
  directed: boolean;
  readonly modes: readonly string[] | undefined;
  constructor(directed = false, modes?: readonly string[]) {
    this.modes = modes;
    this.nodes = new Map();
    this.edges = [];
    this.directed = directed;
  }
  nodeAt(point: Point3): StreetNode | undefined {
    return this.nodes.get(keyOf(point));
  }
  node(point: Point3): StreetNode {
    const key = keyOf(point);
    let node = this.nodes.get(key);
    if (!node) {
      node = { at: point, out: new Map(), index: this.nodes.size };
      this.nodes.set(key, node);
    }
    return node;
  }
  link(a: Point3, b: Point3, surface: string, section?: string, access?: StreetAccess): void {
    const start = this.node(a),
      end = this.node(b);
    if (start === end || start.out.has(end)) return;
    const modes = access?.modes ?? this.modes;
    const edge: StreetEdge = { from: start.at, to: end.at, surface, length: distance(start.at, end.at),
      ...(section && { section }), ...(modes && { modes }), ...(access?.transfer && { transfer: access.transfer }),
      ...(access?.bridgeClearance !== undefined && { bridgeClearance: access.bridgeClearance }),
    };
    start.out.set(end, edge);
    if (!this.directed) end.out.set(start, { ...edge, from: end.at, to: start.at });
    this.edges.push(edge);
  }
  paths(startPoint: Point3, mode?: string, vesselHeight = boatHeight): StreetPaths {
    const canonical = mode === "drive" ? "car" : mode === "cycle" ? "bicycle" : mode;
    const start = this.nodeAt(startPoint);
    const size = this.nodes.size, costs = new Float64Array(size).fill(Infinity), via: { node: StreetNode; edge: StreetEdge }[] = [];
    const cost = (node: StreetNode | undefined): number => node ? costs[node.index] ?? Infinity : Infinity;
    const queue: StreetNode[] = [];
    if (start) {
      costs[start.index] = 0;
      queue.push(start);
    }
    // Small city graphs scan their queue in insertion order; mid-size graphs use an order-preserving heap that
    // breaks equal-cost ties identically to the queue scan; >4000-node real-city graphs use a cost-only heap.
    const heap = size > 500 ? new NodeHeap(size <= 4000) : null;
    const order = heap && size <= 4000 ? new Int32Array(size) : null;
    let nextOrder = 0;
    if (heap && start) {
      if (order) order[start.index] = nextOrder++;
      heap.push(start, 0, 0);
    }
    const next = (): StreetNode | undefined => {
      if (heap) {
        for (let item = heap.pop(); item; item = heap.pop()) if (item.cost === costs[item.node.index]) return item.node;
        return undefined;
      }
      if (!queue.length) return undefined;
      let best = 0;
      for (let i = 1; i < queue.length; i++) if (costs[queue[i]!.index]! < costs[queue[best]!.index]!) best = i;
      return queue.splice(best, 1)[0];
    };
    for (let node = next(); node; node = next()) {
      for (const [to, edge] of node.out) {
        if (canonical === "walk" && edge.transfer === "boarding") continue;
        if (canonical && edge.modes && !edge.modes.includes(canonical)) continue;
        if (mode === "boat" && edge.bridgeClearance !== undefined) {
          const reverse = this.directed ? undefined : to.out.get(node)?.bridgeClearance;
          if (Math.min(edge.bridgeClearance, reverse ?? Infinity) < vesselHeight) continue;
        }
        const reached = costs[node.index]! + edge.length, known = costs[to.index]!;
        if (reached >= known) continue;
        if (known === Infinity) {
          if (order) order[to.index] = nextOrder++;
          else if (!heap) queue.push(to);
        }
        if (heap) heap.push(to, reached, order ? order[to.index]! : 0);
        costs[to.index] = reached;
        via[to.index] = { node, edge };
      }
    }
    return {
      distance: (end) => cost(this.nodeAt(end)),
      to: (end) => {
        let node = this.nodeAt(end)!;
        if (cost(node) === Infinity) return null;
        const legs: StreetEdge[] = [];
        while (node !== start) {
          const step = via[node.index]!;
          legs.push(step.edge);
          node = step.node;
        }
        return legs.reverse();
      },
    };
  }
}

// A binary min-heap of nodes by cost (and optional first-insertion order for exact queue-scan equivalence);
// stale entries are skipped by the caller.
class NodeHeap {
  private readonly items: { node: StreetNode; cost: number; order: number }[] = [];
  private readonly ordered: boolean;
  constructor(ordered = false) { this.ordered = ordered; }
  private less(a: { cost: number; order: number }, b: { cost: number; order: number }): boolean {
    return a.cost < b.cost || (this.ordered && a.cost === b.cost && a.order < b.order);
  }
  push(node: StreetNode, cost: number, order = 0): void {
    const items = this.items;
    items.push({ node, cost, order });
    for (let i = items.length - 1; i > 0;) {
      const parent = (i - 1) >> 1;
      if (!this.less(items[i]!, items[parent]!)) break;
      [items[parent], items[i]] = [items[i]!, items[parent]!];
      i = parent;
    }
  }
  pop(): { node: StreetNode; cost: number } | undefined {
    const items = this.items, top = items[0], last = items.pop();
    if (!top || !last || !items.length) return top;
    items[0] = last;
    for (let i = 0; ;) {
      const l = 2 * i + 1, r = l + 1;
      let least = i;
      if (l < items.length && this.less(items[l]!, items[least]!)) least = l;
      if (r < items.length && this.less(items[r]!, items[least]!)) least = r;
      if (least === i) break;
      [items[least], items[i]] = [items[i]!, items[least]!];
      i = least;
    }
    return top;
  }
}

export function validateBoatClearance(river: StreetGraph, vesselHeight = boatHeight): void {
  for (const edge of river.edges) if (edge.bridgeClearance !== undefined && edge.bridgeClearance < vesselHeight)
    throw Error("Insufficient bridge clearance for canal boat at " + edge.from.join(", "));
}

// Split every crossing of a horizontal and a vertical line, plus doors and stops, into vertices.
export function axisNetwork(lines: StreetLine[], pins: Point2[], height: (x: number, z: number, surface: string) => number, directed = false, modes?: readonly string[]): StreetGraph {
  const graph = new StreetGraph(directed, modes);
  const breaksOf = new Map<StreetLine, Set<number>>(lines.map((l) => [l, new Set([l.lo, l.hi])]));
  const h = lines.filter((l) => !l.vertical),
    v = lines.filter((l) => l.vertical);
  for (const row of h)
    for (const col of v)
      if (row.c >= col.lo && row.c <= col.hi && col.c >= row.lo && col.c <= row.hi) {
        breaksOf.get(row)!.add(col.c);
        breaksOf.get(col)!.add(row.c);
      }
  // Collinear segments can share a curb or run across two adjoining blocks.
  const ends: Point2[] = [
    ...pins,
    ...lines.flatMap((l): Point2[] =>
      l.vertical
        ? [
            [l.c, l.lo],
            [l.c, l.hi],
          ]
        : [
            [l.lo, l.c],
            [l.hi, l.c],
          ],
    ),
  ];
  for (const l of lines) {
    const breaks = breaksOf.get(l)!;
    for (const p of ends) {
      const c = p[l.vertical ? 0 : 1],
        along = p[l.vertical ? 1 : 0];
      if (Math.abs(c - l.c) < 0.00001 && along >= l.lo && along <= l.hi) breaks.add(along);
    }
    const points = [...breaks]
      .sort((a, b) => a - b)
      .map((n): Point3 => {
        const [x, z] = l.vertical ? [l.c, n] : [n, l.c];
        return [x!, height(x!, z!, l.surface), z!];
      });
    for (let i = 1; i < points.length; i++) graph.link(points[i - 1]!, points[i]!, l.surface);
  }
  return graph;
}

export function addLine(lines: StreetLine[], x: number, z: number, xx: number, zz: number, surface: string): void {
  const vertical = Math.abs(x - xx) < 0.00001;
  if (!vertical && Math.abs(z - zz) > 0.00001) throw Error("Street segments must follow one axis.");
  const a = vertical ? z : x,
    b = vertical ? zz : xx;
  if (Math.abs(a - b) < 0.00001) return;
  lines.push({ vertical, c: vertical ? x : z, lo: Math.min(a, b), hi: Math.max(a, b), surface });
}

export const shifted = (point: Point3, dx: number, dz: number, offset: number): Point3 => [point[0] - dz * offset, point[1], point[2] + dx * offset];

// Parallel directed lanes meet only at intersections. Turns stay within the junction.
export function trafficLanes(centers: StreetGraph, offset: number): StreetGraph {
  const lane = new StreetGraph(true);
  const heading = (a: Point3, b: Point3): Point2 => [Math.sign(b[0] - a[0]), Math.sign(b[2] - a[2])];
  for (const node of centers.nodes.values()) {
    const neighbors = [...node.out.keys()];
    for (const next of neighbors) {
      const [dx, dz] = heading(node.at, next.at);
      const depart = shifted(node.at, dx, dz, offset);
      lane.link(depart, shifted(next.at, dx, dz, offset), "lane", node.out.get(next)!.section);
      for (const prev of neighbors) {
        if (prev === next && neighbors.length > 1) continue;
        const [ix, iz] = heading(prev.at, node.at);
        lane.link(shifted(node.at, ix, iz, offset), depart, "junction");
      }
    }
  }
  return lane;
}

export function sampledPath(source: RoadLeg[]): SampledPath | null {
  if (!source.length) return null;
  const legs = roundRoadTurns(source);
  let length = 0;
  const ends = legs.map((leg) => (length += leg.length));
  function pose(leg: RoadLeg, offset: number): SampledPose {
    const { from, to, mode, surface, rideId } = leg;
    const amount = Math.max(0, Math.min(leg.length, offset));
    const location: TurnPose = leg.curve ? sampleTurn(leg, amount) : {
      at: amount === leg.length ? [...to] : [0, 1, 2].map((i) => from[i]! + (to[i]! - from[i]!) * (amount / leg.length)) as Point3,
      heading: leg.heading ?? Math.atan2(to[2] - from[2], to[0] - from[0]),
    };
    return { ...location, mode, surface, ...(rideId && { rideId }) };
  }
  function atDistance(metres: number): SampledPose {
    const step = Math.max(0, Math.min(length, metres));
    let lo = 0, hi = legs.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (ends[mid]! < step) lo = mid + 1;
      else hi = mid;
    }
    return pose(legs[lo]!, step - (ends[lo - 1] || 0));
  }
  const isPrivateVehicle = (leg: RoadLeg) => leg.mode === "drive" || leg.mode === "cart" || leg.mode === "cycle";
  const first = legs.findIndex(isPrivateVehicle);
  const last = legs.findLastIndex(isPrivateVehicle);
  const driveRange: DriveRange | null = first < 0 ? null : {
    start: ends[first - 1] || 0, end: ends[last]!,
    entry: pose(legs[first]!, 0), exit: pose(legs[last]!, legs[last]!.length),
  };
  return { legs, length, driveRange, atDistance, at: (progress: number) => atDistance(progress * length) };
}
