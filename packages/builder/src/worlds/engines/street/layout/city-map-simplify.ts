// The mapped ways with the points a walker or driver would never notice dropped: curves keep their shape within a
// small tolerance, and every point two ways share (a junction) stays, so the network keeps its connections.
import type { CityMap, MapWay } from "./city-map-data.ts";
import { WAY_ONEWAY } from "./city-map-format.ts";
import { projectOnSegment } from "./city-map-plane.ts";
import type { Point2 } from "./street-path-types.ts";

// Safe integer key for quantized map points (0 string allocations); falls back to string for arbitrary floats.
const HALF = 30_000_000, SPAN = 60_000_000;
const key = ([x, z]: Point2): number | string => {
  const rx = Math.round(x * 1000), rz = Math.round(z * 1000);
  if (rx / 1000 === x && rz / 1000 === z && rx > -HALF && rx < HALF && rz > -HALF && rz < HALF) {
    return (rx + HALF) * SPAN + (rz + HALF);
  }
  return x + "/" + z;
};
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
  const uses = new Map<number | string, number>(), seenRun = new Map<number | string, number>();
  for (let r = 0; r < runs.length; r++) {
    for (const p of runs[r]!) {
      const k = key(p);
      if (seenRun.get(k) === r) continue;
      seenRun.set(k, r);
      uses.set(k, (uses.get(k) ?? 0) + 1);
    }
  }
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
export function simplifiedWays(map: CityMap, tolerance = .12): MapWay[] {
  const byTolerance = cache.get(map) ?? new Map<number, MapWay[]>();
  cache.set(map, byTolerance);
  const cached = byTolerance.get(tolerance);
  if (cached) return cached;
  const runs = simplifyRuns(map.ways.map((way) => way.points), tolerance);
  const ways = map.ways.map((way, i): MapWay => ({ ...way, points: runs[i]! }));
  byTolerance.set(tolerance, ways);
  return ways;
}

/** The ways (by index) of the largest connected network among those `accept` admits, plus any substantial bank
 *  connected by ferry terminals (`extraSeeds`) so cross-water transit corridors keep walkable streets on both shores. */
export function mainNetwork(ways: readonly MapWay[], accept: (way: MapWay) => boolean, extraSeeds: readonly Point2[] = []): Set<number> {
  const admitted = ways.flatMap((way, i) => accept(way) ? [i] : []);
  const ids = new Map<number | string, number>();
  const idOf = (p: Point2): number => {
    const k = key(p);
    let id = ids.get(k);
    if (id === undefined) ids.set(k, (id = ids.size));
    return id;
  };
  const wayIds = admitted.map((i) => ways[i]!.points.map(idOf));
  const parent = new Int32Array(ids.size);
  for (let i = 0; i < parent.length; i++) parent[i] = i;
  const find = (k: number): number => {
    let root = k;
    while (parent[root] !== root) root = parent[root]!;
    for (let at = k; at !== root;) {
      const next = parent[at]!;
      parent[at] = root;
      at = next;
    }
    return root;
  };
  for (const pts of wayIds) {
    for (let j = 1; j < pts.length; j++) {
      const a = find(pts[j - 1]!), b = find(pts[j]!);
      if (a !== b) parent[a] = b;
    }
  }
  const sizes = new Int32Array(ids.size);
  let bestRoot = -1, bestSize = -1;
  for (const pts of wayIds) {
    if (!pts.length) continue;
    const root = find(pts[0]!);
    const sz = (sizes[root] = sizes[root]! + pts.length);
    if (sz > bestSize) { bestSize = sz; bestRoot = root; }
  }
  const keptRoots = new Set<number>();
  if (bestRoot >= 0) keptRoots.add(bestRoot);
  if (extraSeeds.length) {
    for (const seed of extraSeeds) {
      let nearRoot = -1, nearD2 = 80 * 80;
      for (let idx = 0; idx < admitted.length; idx++) {
        const first = wayIds[idx]![0];
        if (first === undefined) continue;
        const root = find(first);
        if (sizes[root]! < 20) continue;
        for (const p of ways[admitted[idx]!]!.points) {
          const d2 = (p[0] - seed[0]) ** 2 + (p[1] - seed[1]) ** 2;
          if (d2 < nearD2) { nearD2 = d2; nearRoot = root; }
        }
      }
      if (nearRoot >= 0) keptRoots.add(nearRoot);
    }
  }
  const out = new Set<number>();
  for (let idx = 0; idx < admitted.length; idx++) {
    const first = wayIds[idx]![0];
    if (first !== undefined && keptRoots.has(find(first))) out.add(admitted[idx]!);
  }
  return out;
}

/** The ways (by index) of the largest strongly connected directed network among those `accept` admits,
 *  respecting one-way restrictions so every point on them can both reach and return from every other. */
export function strongNetwork(ways: readonly MapWay[], accept: (way: MapWay) => boolean): Set<number> {
  const admitted = ways.flatMap((way, i) => accept(way) ? [i] : []);
  const ids = new Map<number | string, number>();
  const idOf = (p: Point2): number => {
    const k = key(p);
    let id = ids.get(k);
    if (id === undefined) ids.set(k, (id = ids.size));
    return id;
  };
  const wayIds = admitted.map((i) => ways[i]!.points.map(idOf));
  const n = ids.size;
  const out: number[][] = Array.from({ length: n }, () => []);
  const rev: number[][] = Array.from({ length: n }, () => []);
  for (let idx = 0; idx < admitted.length; idx++) {
    const pts = wayIds[idx]!, oneway = !!(ways[admitted[idx]!]!.flags & WAY_ONEWAY);
    for (let j = 1; j < pts.length; j++) {
      const a = pts[j - 1]!, b = pts[j]!;
      out[a]!.push(b); rev[b]!.push(a);
      if (!oneway) { out[b]!.push(a); rev[a]!.push(b); }
    }
  }
  const seen = new Uint8Array(n), order = new Int32Array(n);
  let orderLen = 0;
  const stackNode: number[] = [], stackEdge: number[] = [];
  for (let start = 0; start < n; start++) {
    if (seen[start] || !out[start]!.length) continue;
    seen[start] = 1;
    stackNode.push(start); stackEdge.push(0);
    while (stackNode.length) {
      const top = stackNode.length - 1, u = stackNode[top]!, nexts = out[u]!;
      const edgeIdx = stackEdge[top]!;
      if (edgeIdx < nexts.length) {
        stackEdge[top] = edgeIdx + 1;
        const next = nexts[edgeIdx]!;
        if (!seen[next]) { seen[next] = 1; stackNode.push(next); stackEdge.push(0); }
      } else { order[orderLen++] = u; stackNode.pop(); stackEdge.pop(); }
    }
  }
  const comp = new Int32Array(n).fill(-1);
  let compId = 0, bestComp = -1, bestSize = 0;
  const dfs: number[] = [];
  for (let k = orderLen - 1; k >= 0; k--) {
    const root = order[k]!;
    if (comp[root] !== -1) continue;
    const cid = compId++;
    comp[root] = cid;
    dfs.push(root);
    let sz = 1;
    while (dfs.length) {
      for (const prev of rev[dfs.pop()!]!) {
        if (comp[prev] === -1) { comp[prev] = cid; dfs.push(prev); sz++; }
      }
    }
    if (sz > bestSize) { bestSize = sz; bestComp = cid; }
  }
  const kept = new Set<number>();
  for (let idx = 0; idx < admitted.length; idx++) {
    if (wayIds[idx]!.every((id) => comp[id] === bestComp)) kept.add(admitted[idx]!);
  }
  return kept;
}
