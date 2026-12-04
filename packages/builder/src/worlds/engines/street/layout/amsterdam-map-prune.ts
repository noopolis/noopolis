// The networks a real-map world hands the simulation: the ways on some shortest trip between two of its doors,
// stops and gate. Everything else stays on the drawn map only, which keeps the compiled world small.
import { StreetGraph } from "../../../shared/layout/street-paths-graph.ts";
import type { Point3 } from "./street-path-types.ts";

const key = (p: Point3): string => Math.round(p[0] * 1000).toString(36) + "." + Math.round(p[2] * 1000).toString(36);
export const edgeKey = (from: Point3, to: Point3): string => key(from) + "|" + key(to);

/** The edges, as "from|to" keys (both directions on an undirected graph), of every shortest path between two
 *  terminals. A directed graph is searched both ways round. */
export function keepJoiningEdges(graph: StreetGraph, terminals: readonly Point3[]): Set<string> {
  const kept = new Set<string>();
  const nodes = terminals.filter((t, i) => graph.nodeAt(t) && terminals.findIndex((u) => key(u) === key(t)) === i);
  for (const [i, from] of nodes.entries()) {
    const paths = graph.paths(from);
    for (const [j, to] of nodes.entries()) {
      if (j === i || (!graph.directed && j < i)) continue;
      for (const edge of paths.to(to) ?? []) {
        kept.add(edgeKey(edge.from, edge.to));
        if (!graph.directed) kept.add(edgeKey(edge.to, edge.from));
      }
    }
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
  const kept = new Set<string>(), left = terminals.filter((t) => graph.nodeAt(t));
  const order = left.splice(0, 1);
  while (left.length) {
    const from = graph.paths(order.at(-1)!);
    let best = 0;
    left.forEach((t, i) => { if (from.distance(t) < from.distance(left[best]!)) best = i; });
    order.push(...left.splice(best, 1));
  }
  for (const [i, from] of order.entries())
    for (const edge of graph.paths(from).to(order[(i + 1) % order.length]!) ?? []) kept.add(edgeKey(edge.from, edge.to));
  return kept;
}
