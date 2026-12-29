// How far it is on foot between two places, along the world's own pavements and crossings.
import type { LiveWorld } from "./live-routines.ts";

type Link = readonly [from: number, to: number, kind?: string, options?: { classes?: readonly string[] }];

/** The length of the shortest walk between two places, Infinity where no pavement joins them. */
export function openingWalks(world: LiveWorld): (from: string, to: string) => number {
  const nodes = (world.navigation?.["nodes"] ?? []) as number[][], links = ((world.navigation?.["links"] ?? []) as Link[])
    .filter(([, , , options]) => !options?.classes || options.classes.includes("w"));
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
  const from = (start: number): Float64Array => {
    const kept = known.get(start);
    if (kept) return kept;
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
          (shelves[Math.floor(there / WIDE)] ??= []).push(to);
        }
      }
    }
    known.set(start, far);
    return far;
  };
  return (a, b) => {
    const start = world.places?.[a]?.["at"] as number | undefined, end = world.places?.[b]?.["at"] as number | undefined;
    if (start === undefined || end === undefined) return Infinity;
    return known.has(end) ? known.get(end)![start]! : from(start)[end]!;
  };
}
