// The networks a real-map world hands the simulation: the ways on some shortest trip between two of its doors,
// stops and gate. Everything else stays on the drawn map only, which keeps the compiled world small.
import { StreetGraph, type StreetEdge } from "../../../shared/layout/street-paths-graph.ts";
import type { Point3 } from "./street-path-types.ts";

const key = (p: Point3): string => Math.round(p[0] * 1000).toString(36) + "." + Math.round(p[2] * 1000).toString(36);
export const edgeKey = (from: Point3, to: Point3): string => key(from) + "|" + key(to);

/** The edges, as "from|to" keys (both directions on an undirected graph), of every shortest path between two
 *  terminals. A directed graph is searched both ways round. */
export function keepJoiningEdges(
  graph: StreetGraph,
  terminals: readonly Point3[],
  edgeWeight?: (edge: StreetEdge) => number,
): Set<string> {
  const kept = new Set<string>(), flat = flatGraph(graph, edgeWeight);
  const nodes = terminals.filter((t, i) => graph.nodeAt(t) && terminals.findIndex((u) => key(u) === key(t)) === i).map((t) => graph.nodeAt(t)!.index);
  const joining = new Set<StreetEdge>();
  for (const [i, from] of nodes.entries()) {
    const ahead = nodes.filter((_, j) => j !== i && (graph.directed || j > i));
    if (!ahead.length) continue;
    const paths = flat.search(from, ahead);
    for (const to of ahead) for (const edge of paths(to) ?? []) joining.add(edge);
  }
  for (const edge of joining) {
    kept.add(edgeKey(edge.from, edge.to));
    if (!graph.directed) kept.add(edgeKey(edge.to, edge.from));
  }
  return kept;
}

/** A directed graph with only the kept edges, sections and surfaces as they were. */
export function prunedGraph(graph: StreetGraph, kept: ReadonlySet<string>): StreetGraph {
  const out = new StreetGraph(graph.directed, graph.modes);
  for (const edge of graph.edges) if (kept.has(edgeKey(edge.from, edge.to))) out.link(edge.from, edge.to, edge.surface, edge.section, edge);
  return out;
}

/** The edges of one round trip through the terminals in nearest-next order: the course a bus circuit drives, and
 *  nothing more, so the compiled world carries no street a bus never takes. */
export function keepCircuit(graph: StreetGraph, terminals: readonly Point3[]): Set<string> {
  const kept = new Set<string>(), flat = flatGraph(graph), left = terminals.flatMap((t) => graph.nodeAt(t)?.index ?? []);
  const order = left.splice(0, 1);
  while (left.length) {
    const from = flat.search(order.at(-1)!, left);
    let best = 0;
    left.forEach((t, i) => { if (from.distance(t) < from.distance(left[best]!)) best = i; });
    order.push(...left.splice(best, 1));
  }
  for (const [i, from] of order.entries()) {
    const to = order[(i + 1) % order.length]!;
    for (const edge of flat.search(from, [to])(to) ?? []) kept.add(edgeKey(edge.from, edge.to));
  }
  return kept;
}

// A graph in flat arrays for the many searches pruning makes: each node's out edges in the order the graph keeps them.
// A search is StreetGraph.paths step for step (a heap above 4000 nodes, else the cheapest of a queue, the first path
// found kept on a tie), so it finds the same paths, but it stops once it has settled its targets, whose paths are then
// final. Its result is the path to a target (null when out of reach), and its distance.
function flatGraph(graph: StreetGraph, edgeWeight?: (edge: StreetEdge) => number) {
  const size = graph.nodes.size, first = new Int32Array(size + 1), ends: number[] = [], lengths: number[] = [], edges: StreetEdge[] = [];
  for (const node of graph.nodes.values()) {
    first[node.index] = edges.length;
    for (const [to, edge] of node.out) {
      ends.push(to.index);
      lengths.push(edgeWeight ? edgeWeight(edge) : edge.length);
      edges.push(edge);
    }
  }
  first[size] = edges.length;
  const end = Int32Array.from(ends), length = Float64Array.from(lengths);
  const cost = new Float64Array(size).fill(Infinity), via = new Int32Array(size).fill(-1), from = new Int32Array(size).fill(-1);
  const touched = new Int32Array(size), targetMask = new Uint8Array(size);
  let touchedCount = 0;
  const heap = size > 500 ? new IndexHeap(size <= 4000) : null;
  const order = heap && size <= 4000 ? new Int32Array(size) : null;
  return {
    search(start: number, targets: readonly number[]): ((to: number) => StreetEdge[] | null) & { distance(to: number): number } {
      for (let i = 0; i < touchedCount; i++) cost[touched[i]!] = Infinity;
      touchedCount = 0;
      heap?.reset();
      const queue: number[] = heap ? [] : [start];
      let leftCount = 0, nextOrder = 0;
      for (const t of targets) {
        if (!targetMask[t]) { targetMask[t] = 1; leftCount++; }
      }
      cost[start] = 0;
      touched[touchedCount++] = start;
      if (order) order[start] = nextOrder++;
      heap?.push(start, 0, 0);
      const next = (): number => {
        if (heap) {
          for (let item = heap.pop(); item >= 0; item = heap.pop()) if (heap.cost === cost[item]) return item;
          return -1;
        }
        if (!queue.length) return -1;
        let best = 0;
        for (let i = 1; i < queue.length; i++) if (cost[queue[i]!]! < cost[queue[best]!]!) best = i;
        return queue.splice(best, 1)[0]!;
      };
      for (let node = next(); node >= 0; node = next()) {
        if (targetMask[node]) {
          targetMask[node] = 0;
          if (--leftCount === 0) break;
        }
        for (let e = first[node]!; e < first[node + 1]!; e++) {
          const to = end[e]!, reached = cost[node]! + length[e]!, known = cost[to]!;
          if (reached >= known) continue;
          if (known === Infinity) {
            touched[touchedCount++] = to;
            if (order) order[to] = nextOrder++;
            if (!heap) queue.push(to);
          }
          if (heap) heap.push(to, reached, order ? order[to]! : 0);
          cost[to] = reached;
          via[to] = e;
          from[to] = node;
        }
      }
      if (leftCount > 0) for (const t of targets) targetMask[t] = 0;
      const path = (to: number): StreetEdge[] | null => {
        if (cost[to] === Infinity) return null;
        const legs: StreetEdge[] = [];
        for (let node = to; node !== start; node = from[node]!) legs.push(edges[via[node]!]!);
        return legs.reverse();
      };
      return Object.assign(path, { distance: (to: number): number => cost[to]! });
    },
  };
}

// StreetGraph's binary min-heap of nodes by cost (and optional first-insertion order), in typed arrays:
// the same comparisons, so the same order.
class IndexHeap {
  private nodes = new Int32Array(1024);
  private costs = new Float64Array(1024);
  private orders: Int32Array | null;
  private size = 0;
  // The cost of the node the last pop returned.
  cost = 0;
  constructor(ordered = false) { this.orders = ordered ? new Int32Array(1024) : null; }
  reset(): void { this.size = 0; }
  private less(a: number, b: number): boolean {
    const ca = this.costs[a]!, cb = this.costs[b]!;
    return ca < cb || (this.orders !== null && ca === cb && this.orders[a]! < this.orders[b]!);
  }
  push(node: number, cost: number, order = 0): void {
    if (this.size === this.nodes.length) {
      const nodes = new Int32Array(this.size * 2), costs = new Float64Array(this.size * 2);
      nodes.set(this.nodes);
      costs.set(this.costs);
      [this.nodes, this.costs] = [nodes, costs];
      if (this.orders) {
        const orders = new Int32Array(this.size * 2);
        orders.set(this.orders);
        this.orders = orders;
      }
    }
    let i = this.size++;
    this.nodes[i] = node;
    this.costs[i] = cost;
    if (this.orders) this.orders[i] = order;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (!this.less(i, parent)) break;
      this.swap(parent, i);
      i = parent;
    }
  }
  // The cheapest node (-1 when none), its cost in `cost`.
  pop(): number {
    if (!this.size) return -1;
    const top = this.nodes[0]!;
    this.cost = this.costs[0]!;
    const last = --this.size;
    if (!last) return top;
    this.nodes[0] = this.nodes[last]!;
    this.costs[0] = this.costs[last]!;
    if (this.orders) this.orders[0] = this.orders[last]!;
    for (let i = 0; ;) {
      const l = 2 * i + 1, r = l + 1;
      let least = i;
      if (l < this.size && this.less(l, least)) least = l;
      if (r < this.size && this.less(r, least)) least = r;
      if (least === i) break;
      this.swap(least, i);
      i = least;
    }
    return top;
  }
  private swap(a: number, b: number): void {
    const { nodes, costs, orders } = this, node = nodes[a]!, cost = costs[a]!;
    nodes[a] = nodes[b]!;
    costs[a] = costs[b]!;
    nodes[b] = node;
    costs[b] = cost;
    if (orders) {
      const ord = orders[a]!;
      orders[a] = orders[b]!;
      orders[b] = ord;
    }
  }
}
