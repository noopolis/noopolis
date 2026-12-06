// The mapped ways with the points a walker or driver would never notice dropped: curves keep their shape within a
// small tolerance, and every point two ways share (a junction) stays, so the network keeps its connections.
import type { CityMap, MapWay } from "./city-map-data.ts";
import { WAY_ONEWAY } from "./city-map-format.ts";
import { projectOnSegment } from "./city-map-plane.ts";
import type { Point2 } from "./street-path-types.ts";

const key = ([x, z]: Point2): string => x + "/" + z;
const cache = new WeakMap<CityMap, Map<number, MapWay[]>>();

function douglasPeucker(points: readonly Point2[], from: number, to: number, tolerance: number, keep: boolean[]): void {
  let worst = -1, distance = tolerance;
  for (let i = from + 1; i < to; i++) {
    const d = projectOnSegment(points[i]!, points[from]!, points[to]!).distance;
    if (d > distance) [worst, distance] = [i, d];
  }
  if (worst < 0) return;
  keep[worst] = true;
  douglasPeucker(points, from, worst, tolerance, keep);
  douglasPeucker(points, worst, to, tolerance, keep);
}

/** Polylines simplified to `tolerance` units, keeping their ends and every point two of them share. */
export function simplifyRuns(runs: readonly (readonly Point2[])[], tolerance = .35): Point2[][] {
  const uses = new Map<string, number>();
  for (const run of runs) for (const p of new Set(run.map(key))) uses.set(p, (uses.get(p) ?? 0) + 1);
  return runs.map((points) => {
    const keep = points.map((p, i) => i === 0 || i === points.length - 1 || (uses.get(key(p)) ?? 0) > 1);
    let from = 0;
    for (let i = 1; i < points.length; i++) if (keep[i]) {
      douglasPeucker(points, from, i, tolerance, keep);
      from = i;
    }
    return points.filter((_, i) => keep[i]);
  });
}

/** The map's ways, simplified between the points they share. */
export function simplifiedWays(map: CityMap, tolerance = .35): MapWay[] {
  const byTolerance = cache.get(map) ?? new Map<number, MapWay[]>();
  cache.set(map, byTolerance);
  const cached = byTolerance.get(tolerance);
  if (cached) return cached;
  const runs = simplifyRuns(map.ways.map((way) => way.points), tolerance);
  const ways = map.ways.map((way, i): MapWay => ({ ...way, points: runs[i]! }));
  byTolerance.set(tolerance, ways);
  return ways;
}

/** The ways (by index) of the largest connected network among those `accept` admits: a door or stop pinned to
 *  one of them reaches every other. */
export function mainNetwork(ways: readonly MapWay[], accept: (way: MapWay) => boolean): Set<number> {
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    let root = k;
    while (parent.get(root) !== root) root = parent.get(root)!;
    for (let at = k; at !== root;) {
      const next = parent.get(at)!;
      parent.set(at, root);
      at = next;
    }
    return root;
  };
  const admitted = ways.flatMap((way, i) => accept(way) ? [i] : []);
  for (const i of admitted) for (const p of ways[i]!.points) if (!parent.has(key(p))) parent.set(key(p), key(p));
  for (const i of admitted) {
    const points = ways[i]!.points;
    for (let j = 1; j < points.length; j++) {
      const a = find(key(points[j - 1]!)), b = find(key(points[j]!));
      if (a !== b) parent.set(a, b);
    }
  }
  const sizes = new Map<string, number>();
  for (const i of admitted) {
    const root = find(key(ways[i]!.points[0]!));
    sizes.set(root, (sizes.get(root) ?? 0) + ways[i]!.points.length);
  }
  const largest = [...sizes].sort((a, b) => b[1] - a[1])[0]?.[0];
  return new Set(admitted.filter((i) => find(key(ways[i]!.points[0]!)) === largest));
}

/** The ways (by index) of the largest strongly connected directed network among those `accept` admits,
 *  respecting one-way restrictions so every point on them can both reach and return from every other. */
export function strongNetwork(ways: readonly MapWay[], accept: (way: MapWay) => boolean): Set<number> {
  const admitted = ways.flatMap((way, i) => accept(way) ? [i] : []);
  const out = new Map<string, string[]>(), rev = new Map<string, string[]>();
  const link = (graph: Map<string, string[]>, a: string, b: string): void => {
    const list = graph.get(a);
    if (list) list.push(b);
    else graph.set(a, [b]);
  };
  for (const i of admitted) {
    const way = ways[i]!, oneway = !!(way.flags & WAY_ONEWAY);
    for (let j = 1; j < way.points.length; j++) {
      const a = key(way.points[j - 1]!), b = key(way.points[j]!);
      link(out, a, b); link(rev, b, a);
      if (!oneway) { link(out, b, a); link(rev, a, b); }
    }
  }
  const seen = new Set<string>(), order: string[] = [];
  for (const start of out.keys()) {
    if (seen.has(start)) continue;
    seen.add(start);
    const stack: [string, number][] = [[start, 0]];
    while (stack.length) {
      const top = stack.at(-1)!, nexts = out.get(top[0]);
      if (nexts && top[1] < nexts.length) {
        const next = nexts[top[1]++]!;
        if (!seen.has(next)) { seen.add(next); stack.push([next, 0]); }
      } else { order.push(top[0]); stack.pop(); }
    }
  }
  const visited = new Set<string>();
  let largest = new Set<string>();
  for (let k = order.length - 1; k >= 0; k--) {
    const root = order[k]!;
    if (visited.has(root)) continue;
    const component = new Set<string>([root]);
    visited.add(root);
    const stack = [root];
    while (stack.length) for (const prev of rev.get(stack.pop()!) ?? [])
      if (!visited.has(prev)) { visited.add(prev); component.add(prev); stack.push(prev); }
    if (component.size > largest.size) largest = component;
  }
  return new Set(admitted.filter((i) => ways[i]!.points.every((p) => largest.has(key(p)))));
}
