// Pedestrian nodes occupy their own range, even where their XYZ coincides
// with a bus or traffic lane. A street crossing can only lead to another walk.
import type { NavigationLink, WalkwayProfile } from "./street-navigation-graph.ts";

export interface WalkLegShape { from: number[]; to: number[]; length: number }

export interface WalkEdge extends WalkLegShape { section?: string; surface?: string; transfer?: string }

export interface WalkNode { at: number[] }

export interface WalkNetwork {
  edges: WalkEdge[];
  nodeAt: (at: number[]) => WalkNode | undefined;
}

export interface WalkBinding {
  parts: { legs: WalkLegShape[]; range: [number, number] }[];
  bind: (result: { via: [number, number][] }) => void;
}

export interface WalkTarget {
  nodes: number[][];
  links: NavigationLink[];
}

interface Step { to: WalkNode; edge: WalkEdge }

const round = (value: number, scale: number) => Math.round(value * scale) / scale;
// A gate's progress at the coarsest precision that stays after the gate written before it and before the true
// progress of the next one, so a gate rounded up never overtakes the gate that follows it.
const roundProgress = (n: number, min = -1, max = Infinity): number => {
  const r = (scale: number) => (n > 0.5 ? round(1 - round(1 - n, scale), scale) : round(n, scale));
  for (const scale of [1e3, 1e4, 1e5, 1e6]) {
    const p = r(scale);
    if (p > min && p < max - 1e-7) return p;
  }
  return r(1e8);
};
const distance = (a: number[], b: number[]) => Math.hypot(...b.map((v, i) => v - a[i]!));

function walkwayProfile(edge: WalkEdge, widths: ReadonlyMap<string, number>, doorway: boolean): WalkwayProfile | undefined {
  // Walkers enter a building in file. At a short threshold, side-by-side lanes can cross while merging at the door.
  if (doorway) return { lanes: 1 };
  if (edge.surface === "crossing" || edge.section?.startsWith("walk/crossing/")) return { lanes: 3 };
  const width = edge.section === undefined ? undefined : widths.get(edge.section);
  return width === undefined ? undefined : { width };
}

export function appendWalkGraph(graph: WalkTarget, streets: { walk: WalkNetwork; walkways?: readonly unknown[] }, bindings: WalkBinding[]): void {
  const widths = new Map<string, number>();
  for (const way of streets.walkways ?? []) {
    const { id, walkWidth } = way as { id?: unknown; walkWidth?: unknown };
    if (typeof id === "string" && typeof walkWidth === "number") widths.set(id, walkWidth);
  }
  const walk = streets.walk, routes: WalkBinding[] = [], endpoints = new Set<WalkNode | undefined>();
  const traversed = new Map<WalkNode, Set<WalkNode>>();
  const markUsed = (a: WalkNode, b: WalkNode) => {
    let set = traversed.get(a);
    if (!set) traversed.set(a, set = new Set());
    set.add(b);
  };
  for (const binding of bindings) {
    const stops = binding.parts.flatMap(({ legs }) => [walk.nodeAt(legs[0]!.from), walk.nodeAt(legs.at(-1)!.to)]);
    if (stops.some(stop => !stop)) continue;
    for (const stop of stops) endpoints.add(stop);
    for (const { legs } of binding.parts)
      for (const leg of legs) {
        const a = walk.nodeAt(leg.from), b = walk.nodeAt(leg.to);
        if (a && b) { markUsed(a, b); markUsed(b, a); }
      }
    routes.push(binding);
  }
  const adjacency = new Map<WalkNode, Step[]>();
  function connect(from: WalkNode, to: WalkNode, edge: WalkEdge) {
    if (!adjacency.has(from)) adjacency.set(from, []);
    adjacency.get(from)!.push({ to, edge });
  }
  for (const edge of walk.edges) {
    const from = walk.nodeAt(edge.from)!, to = walk.nodeAt(edge.to)!;
    const bay = (edge.transfer ?? edge.surface) === "parking-access" && (endpoints.has(from) || endpoints.has(to));
    const park = edge.surface === "park-path" && !!traversed.get(from)?.has(to);
    if (!edge.section?.startsWith("walk/") && !bay && !park) continue;
    connect(from, to, edge);
    connect(to, from, edge);
  }
  const ids = new Map<WalkNode, number>();
  for (const [node, edges] of adjacency) {
    if (edges.length === 2 && !endpoints.has(node)) {
      const [a, b] = edges as [Step, Step];
      if (a.edge.section === b.edge.section &&
        Math.abs(distance(a.to.at, b.to.at) - a.edge.length - b.edge.length) < .000001) continue;
    }
    ids.set(node, graph.nodes.length);
    graph.nodes.push([...node.at.map(n => round(n, 1e3)), 0]);
  }
  const linked = new Map<number, Set<number>>();
  for (const [node, from] of ids) {
    const destinations = new Set<number>();
    linked.set(from, destinations);
    for (const { to, edge } of adjacency.get(node)!) {
      let previous = node, next = to;
      while (!ids.has(next)) {
        const onward: Step = adjacency.get(next)!.find(step => step.to !== previous)!;
        previous = next;
        next = onward.to;
      }
      const end = ids.get(next)!;
      if (from === end || destinations.has(end)) continue;
      const doorway = edge.surface === "doorway" || (edge.surface === "entrance" &&
        [node, to].some(endpoint => adjacency.get(endpoint)?.some(step => step.edge.surface === "doorway")));
      const profile = walkwayProfile(edge, widths, doorway);
      graph.links.push(edge.section && profile ? [from, end, edge.section, profile] : edge.section ? [from, end, edge.section] : [from, end]);
      destinations.add(end);
    }
  }
  for (const { parts, bind } of routes) {
    const marks: [number, number][] = [], via: [number, number][] = [];
    function mark(at: number[], progress: number) {
      const id = ids.get(walk.nodeAt(at)!);
      if (id === undefined || id === marks.at(-1)?.[1]) return;
      marks.push([progress, id]);
    }
    for (const { legs, range } of parts) {
      let travelled = 0;
      const length = legs.reduce((sum, leg) => sum + leg.length, 0);
      mark(legs[0]!.from, range[0]);
      for (const leg of legs) {
        travelled += leg.length;
        mark(leg.to, range[0] + (range[1] - range[0]) * travelled / length);
      }
    }
    for (const [i, [progress, id]] of marks.entries())
      via.push([roundProgress(progress, via.at(-1)?.[0] ?? -1, marks[i + 1]?.[0] ?? Infinity), id]);
    if (via.length > 1 && via.every(([progress, id], i) => !i ||
      (progress > via[i - 1]![0] && linked.get(via[i - 1]![1])?.has(id)))) bind({ via });
  }
}
