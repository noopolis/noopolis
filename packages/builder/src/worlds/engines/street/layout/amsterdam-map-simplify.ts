// The mapped ways with the points a walker or driver would never notice dropped: curves keep their shape within a
// small tolerance, and every point two ways share (a junction) stays, so the network keeps its connections.
import type { AmsterdamMap, MapWay } from "./amsterdam-map-data.ts";
import { projectOnSegment } from "./amsterdam-map-plane.ts";
import type { Point2 } from "./street-path-types.ts";

const key = ([x, z]: Point2): string => x + "/" + z;
const cache = new WeakMap<AmsterdamMap, Map<number, MapWay[]>>();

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
export function simplifiedWays(map: AmsterdamMap, tolerance = .35): MapWay[] {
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
