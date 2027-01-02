// How far it is on foot between two places, along the world's own pavements and crossings.
import type { LiveWorld } from "./live-routines.ts";

/** A link of the navigation network: its two nodes, then its section, its options or both. */
export type WalkLink = readonly [from: number, to: number, kind?: string | LinkOptions, options?: LinkOptions];
interface LinkOptions { classes?: readonly string[] }

/** The shortest ways over a set of links, each open in both directions. */
export function walkGraph(nodes: readonly (readonly number[])[], links: readonly WalkLink[]) {
  // Each node's links in one row of `next` and `long`, from `rows[node]` on.
  const rows = new Int32Array(nodes.length + 1), next = new Int32Array(links.length * 2), long = new Float64Array(links.length * 2);
  for (const [a, b] of links) { rows[a + 1]!++; rows[b + 1]!++; }
  for (let n = 0; n < nodes.length; n++) rows[n + 1]! += rows[n]!;
  const filled = rows.slice(), add = (a: number, b: number, length: number): void => { const at = filled[a]!++; next[at] = b; long[at] = length; };
  for (const [a, b] of links) {
    const length = Math.hypot(nodes[a]![0]! - nodes[b]![0]!, nodes[a]![2]! - nodes[b]![2]!);
    add(a, b, length);
    add(b, a, length);
  }
  const known = new Map<number, Float64Array>();
  // Dijkstra with a shelf for every WIDE metres in place of a sorted queue.
  const WIDE = 4;
  const search = (start: number, before?: Int32Array): Float64Array => {
    const far = new Float64Array(nodes.length).fill(Infinity), shelves: number[][] = [[start]];
    far[start] = 0;
    for (let shelf = 0; shelf < shelves.length; shelf++) {
      const list = shelves[shelf];
      if (list) for (const node of list) {
        const here = far[node]!;
        if (here < shelf * WIDE) continue; // Reached sooner on an earlier shelf.
        for (let at = rows[node]!; at < rows[node + 1]!; at++) {
          const there = here + long[at]!, to = next[at]!;
          if (there >= far[to]!) continue;
          far[to] = there;
          if (before) before[to] = node;
          (shelves[Math.floor(there / WIDE)] ??= []).push(to);
        }
      }
    }
    known.set(start, far);
    return far;
  };
  const trees = new Map<number, Int32Array>();
  return {
    /** The length of the shortest way, Infinity where no link joins the two nodes. */
    length: (start: number, end: number): number => known.has(end) ? known.get(end)![start]! : (known.get(start) ?? search(start))[end]!,
    /** The nodes of the shortest way, both ends included. */
    path(start: number, end: number): number[] | undefined {
      let before = trees.get(start);
      if (!before) {
        trees.set(start, before = new Int32Array(nodes.length).fill(-1));
        search(start, before);
      }
      const way = [end];
      while (way[0] !== start) {
        const node = before[way[0]!]!;
        if (node < 0) return undefined;
        way.unshift(node);
      }
      return way;
    },
  };
}

/** The length of the shortest walk between two places, Infinity where no pavement joins them. */
export function openingWalks(world: LiveWorld): (from: string, to: string) => number {
  const nodes = (world.navigation?.["nodes"] ?? []) as number[][];
  const graph = walkGraph(nodes, ((world.navigation?.["links"] ?? []) as WalkLink[])
    .filter(([, , , options]) => options?.classes?.includes("w") ?? true));
  return (a, b) => {
    const start = world.places?.[a]?.["at"] as number | undefined, end = world.places?.[b]?.["at"] as number | undefined;
    return start === undefined || end === undefined ? Infinity : graph.length(start, end);
  };
}
