import { roundRoadTurns, sampleTurn } from "./street-turns.ts";
import { IndexHeap } from "./street-search-heap.ts";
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

interface PackedAdjacency { version: number; first: Int32Array; to: Int32Array; edges: StreetEdge[]; byIndex: StreetNode[] }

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
      this.version++;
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
    this.version++;
  }
  // The adjacency in flat arrays, in each node's insertion order, rebuilt whenever a node or link was added.
  private packed: PackedAdjacency | undefined;
  private version = 0;
  private adjacency(): PackedAdjacency {
    if (this.packed?.version === this.version) return this.packed;
    const byIndex: StreetNode[] = new Array(this.nodes.size);
    let links = 0;
    for (const node of this.nodes.values()) { byIndex[node.index] = node; links += node.out.size; }
    const first = new Int32Array(byIndex.length + 1), to = new Int32Array(links), edges: StreetEdge[] = new Array(links);
    let k = 0;
    for (let i = 0; i < byIndex.length; i++) {
      first[i] = k;
      for (const [next, edge] of byIndex[i]!.out) { to[k] = next.index; edges[k++] = edge; }
    }
    first[byIndex.length] = k;
    return this.packed = { version: this.version, first, to, edges, byIndex };
  }
  paths(startPoint: Point3, mode?: string, vesselHeight = boatHeight): StreetPaths {
    const canonical = mode === "drive" ? "car" : mode === "cycle" ? "bicycle" : mode;
    const start = this.nodeAt(startPoint);
    const { first, to: targets, edges, byIndex } = this.adjacency();
    const size = byIndex.length, costs = new Float64Array(size).fill(Infinity);
    const viaNode = new Int32Array(size), viaEdge: StreetEdge[] = new Array(size);
    const queue: number[] = [];
    if (start) {
      costs[start.index] = 0;
      queue.push(start.index);
    }
    // Small city graphs scan their queue in insertion order; mid-size graphs use an order-preserving heap that
    // breaks equal-cost ties identically to the queue scan; >4000-node real-city graphs use a cost-only heap.
    const heap = size > 500 ? new IndexHeap(size <= 4000, size) : null;
    const order = heap && size <= 4000 ? new Int32Array(size) : null;
    let nextOrder = 0;
    if (heap && start) {
      if (order) order[start.index] = nextOrder++;
      heap.push(start.index, 0, 0);
    }
    const next = (): number => {
      if (heap) {
        for (let item = heap.pop(); item >= 0; item = heap.pop()) if (heap.popped === costs[item]) return item;
        return -1;
      }
      if (!queue.length) return -1;
      let best = 0;
      for (let i = 1; i < queue.length; i++) if (costs[queue[i]!]! < costs[queue[best]!]!) best = i;
      return queue.splice(best, 1)[0]!;
    };
    const relax = (node: number): void => {
      const base = costs[node]!;
      for (let k = first[node]!, end = first[node + 1]!; k < end; k++) {
        const edge = edges[k]!, to = targets[k]!;
        if (canonical === "walk" && edge.transfer === "boarding") continue;
        if (canonical && edge.modes && !edge.modes.includes(canonical)) continue;
        if (mode === "boat" && edge.bridgeClearance !== undefined) {
          const reverse = this.directed ? undefined : byIndex[to]!.out.get(byIndex[node]!)?.bridgeClearance;
          if (Math.min(edge.bridgeClearance, reverse ?? Infinity) < vesselHeight) continue;
        }
        const reached = base + edge.length, known = costs[to]!;
        if (reached >= known) continue;
        if (known === Infinity) {
          if (order) order[to] = nextOrder++;
          else if (!heap) queue.push(to);
        }
        if (heap) heap.push(to, reached, order ? order[to]! : 0);
        costs[to] = reached;
        viaNode[to] = node;
        viaEdge[to] = edge;
      }
    };
    // The search settles nodes in cost order only as far as a query needs and resumes from there for the next
    // one, so a walk to the next corner no longer pays for the whole city. Pausing between settles keeps the
    // order, and so every cost and route, exactly that of a search run to the end.
    const settled = new Uint8Array(size);
    let done = false;
    const reach = (node: StreetNode | undefined): number => {
      if (!node || node.index >= size) return Infinity;
      while (!settled[node.index] && !done) {
        const item = next();
        if (item < 0) done = true;
        else { settled[item] = 1; relax(item); }
      }
      return costs[node.index]!;
    };
    return {
      distance: (end) => reach(this.nodeAt(end)),
      to: (end) => {
        const node = this.nodeAt(end);
        if (!node || !start || reach(node) === Infinity) return null;
        const legs: StreetEdge[] = [];
        for (let i = node.index; i !== start.index; i = viaNode[i]!) legs.push(viaEdge[i]!);
        return legs.reverse();
      },
    };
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
