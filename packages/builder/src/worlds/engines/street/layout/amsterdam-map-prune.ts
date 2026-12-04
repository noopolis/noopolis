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
