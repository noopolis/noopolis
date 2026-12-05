// A street graph as typed arrays, so a worker can build one and hand it to the page: its nodes in the order they were
// made, its edges in the order they were linked. Unpacking links them again in that order, so the nodes keep their
// indices and each node its edges in the same order: searches on the copy settle ties as they did on the original.
import { StreetGraph, type StreetAccess } from "./street-paths-graph.ts";
import type { Point3 } from "./street-turns.ts";

export interface PackedGraph {
  directed: boolean;
  modes?: readonly string[] | undefined;
  // x, y and z of each node.
  nodes: Float64Array;
  // Per edge: from and to nodes, then its surface, section, modes and transfer as indices into `strings` (-1: none).
  edges: Int32Array;
  // Per edge: its bridge clearance (NaN: none).
  clearances: Float64Array;
  strings: string[];
}

const FIELDS = 6;

export function packGraph(graph: StreetGraph): PackedGraph {
  const strings: string[] = [], index = new Map<string, number>(), node = new Map<Point3, number>();
  const text = (value: string | undefined): number => {
    if (value === undefined) return -1;
    let at = index.get(value);
    if (at === undefined) index.set(value, at = strings.push(value) - 1);
    return at;
  };
  const nodes = new Float64Array(graph.nodes.size * 3);
  let i = 0;
  for (const { at } of graph.nodes.values()) {
    node.set(at, i);
    nodes.set(at, 3 * i++);
  }
  const edges = new Int32Array(graph.edges.length * FIELDS), clearances = new Float64Array(graph.edges.length);
  graph.edges.forEach((edge, e) => {
    edges.set([node.get(edge.from)!, node.get(edge.to)!, text(edge.surface), text(edge.section), text(edge.modes && JSON.stringify(edge.modes)), text(edge.transfer)], e * FIELDS);
    clearances[e] = edge.bridgeClearance ?? NaN;
  });
  return { directed: graph.directed, ...(graph.modes && { modes: graph.modes }), nodes, edges, clearances, strings };
}

export function unpackGraph({ directed, modes, nodes, edges, clearances, strings }: PackedGraph): StreetGraph {
  const graph = new StreetGraph(directed, modes), at: Point3[] = [];
  for (let i = 0; i < nodes.length; i += 3) at.push(graph.node([nodes[i]!, nodes[i + 1]!, nodes[i + 2]!]).at);
  const text = (i: number): string | undefined => i < 0 ? undefined : strings[i];
  const modeLists = new Map<number, string[]>();
  const modesAt = (i: number): string[] => modeLists.get(i) ?? modeLists.set(i, JSON.parse(strings[i]!) as string[]).get(i)!;
  for (let e = 0; e < clearances.length; e++) {
    const [from = 0, to = 0, surface = -1, section = -1, ways = -1, transfer = -1] = edges.subarray(e * FIELDS, e * FIELDS + FIELDS);
    const access: StreetAccess = {}, clearance = clearances[e]!;
    if (ways >= 0) access.modes = modesAt(ways);
    if (transfer >= 0) access.transfer = strings[transfer] as NonNullable<StreetAccess["transfer"]>;
    if (!Number.isNaN(clearance)) access.bridgeClearance = clearance;
    graph.link(at[from]!, at[to]!, text(surface) ?? "", text(section), access);
  }
  return graph;
}
