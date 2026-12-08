// The drawn OSM surface tram rails as a graph: rail polylines joined at shared nodes and split at turnouts, with
// the pins that put a stop on a rail and the heap the circuit tracer searches with. Pure layout geometry.
import type { CityMap } from "./city-map-data.ts";
import { projectOnSegment } from "./city-map-plane.ts";
import { drawnRailPoints, isTramTrack } from "./city-rail-drawn.ts";
import type { Point2 } from "./street-path-types.ts";

// Vertex merge: tracks share a node at exactly the same point (a mapped node, or the middle of the curve two tracks
// meet end to end), while two branches curving out of one switch run only centimetres apart at first.
const VERTEX_MERGE = 0.005;
// T-junction split distance when one rail polyline's endpoint meets another rail segment's interior (turnouts/switches).
const SPLIT_REACH = 0.25;
const GRID_CELL = 4;

export interface RailEdge { readonly u: number; readonly v: number; readonly len: number }
export interface AdjEdge { readonly to: number; readonly len: number }
export interface TramTrackGraph {
  readonly verts: readonly Point2[];
  readonly edges: readonly RailEdge[];
  readonly adj: readonly (readonly AdjEdge[])[];
  readonly edgeGrid: ReadonlyMap<number, readonly number[]>;
}
export interface RailPin {
  readonly at: Point2; readonly u: number; readonly v: number;
  readonly du: number; readonly dv: number; readonly exactVert?: number | undefined;
}

const graphCache = new WeakMap<CityMap, TramTrackGraph>();
const cellKey = (cx: number, cz: number): number => (cx + 32768) * 65536 + (cz + 32768);
const pushCell = <T>(map: Map<number, T[]>, key: number, value: T): void => {
  const list = map.get(key);
  if (list) list.push(value); else map.set(key, [value]);
};

function buildTramTrackGraph(map: CityMap): TramTrackGraph {
  // The lines the tracks are drawn along (city-rail-drawn.ts), so trams ride the drawn rails through every curve.
  const rails = map.rails.filter(isTramTrack).map((r) => ({ points: drawnRailPoints(map.rails, r) }));
  const verts: Point2[] = [], adj: AdjEdge[][] = [], edges: RailEdge[] = [];
  const vertGrid = new Map<number, number[]>(), edgeGrid = new Map<number, number[]>(), edgeKeys = new Set<string>();

  const addVert = (p: Point2): number => {
    const cx = Math.floor(p[0] / GRID_CELL), cz = Math.floor(p[1] / GRID_CELL);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        for (const id of vertGrid.get(cellKey(cx + dx, cz + dz)) ?? []) {
          const q = verts[id]!;
          if (Math.hypot(q[0] - p[0], q[1] - p[1]) < VERTEX_MERGE) return id;
        }
      }
    }
    const id = verts.length;
    verts.push([p[0], p[1]]);
    adj.push([]);
    pushCell(vertGrid, cellKey(cx, cz), id);
    return id;
  };

  const link = (a: number, b: number): void => {
    if (a === b) return;
    const key = a < b ? `${a}:${b}` : `${b}:${a}`;
    if (edgeKeys.has(key)) return;
    const pa = verts[a]!, pb = verts[b]!, len = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]);
    if (len < 1e-4) return;
    edgeKeys.add(key);
    const edgeIdx = edges.length;
    edges.push({ u: a, v: b, len });
    adj[a]!.push({ to: b, len });
    adj[b]!.push({ to: a, len });
    const minCx = Math.floor(Math.min(pa[0], pb[0]) / GRID_CELL), maxCx = Math.floor(Math.max(pa[0], pb[0]) / GRID_CELL);
    const minCz = Math.floor(Math.min(pa[1], pb[1]) / GRID_CELL), maxCz = Math.floor(Math.max(pa[1], pb[1]) / GRID_CELL);
    for (let cx = minCx; cx <= maxCx; cx++) for (let cz = minCz; cz <= maxCz; cz++) pushCell(edgeGrid, cellKey(cx, cz), edgeIdx);
  };

  // Index rail polyline endpoints so T-junction turnouts split the through-rail at the exact switch point.
  const ends: Point2[] = [], endGrid = new Map<number, number[]>();
  for (const r of rails) {
    for (const ep of [r.points[0]!, r.points[r.points.length - 1]!]) {
      pushCell(endGrid, cellKey(Math.floor(ep[0] / GRID_CELL), Math.floor(ep[1] / GRID_CELL)), ends.push(ep) - 1);
    }
  }

  for (const r of rails) {
    for (let i = 0; i + 1 < r.points.length; i++) {
      const a = r.points[i]!, b = r.points[i + 1]!;
      const minCx = Math.floor((Math.min(a[0], b[0]) - SPLIT_REACH) / GRID_CELL);
      const maxCx = Math.floor((Math.max(a[0], b[0]) + SPLIT_REACH) / GRID_CELL);
      const minCz = Math.floor((Math.min(a[1], b[1]) - SPLIT_REACH) / GRID_CELL);
      const maxCz = Math.floor((Math.max(a[1], b[1]) + SPLIT_REACH) / GRID_CELL);
      const splits: { t: number; at: Point2 }[] = [];
      for (let cx = minCx; cx <= maxCx; cx++) {
        for (let cz = minCz; cz <= maxCz; cz++) {
          for (const ei of endGrid.get(cellKey(cx, cz)) ?? []) {
            const hit = projectOnSegment(ends[ei]!, a, b);
            if (hit.distance < SPLIT_REACH && hit.t > 0.01 && hit.t < 0.99) splits.push({ t: hit.t, at: hit.at });
          }
        }
      }
      splits.sort((u, v) => u.t - v.t);
      let prev = addVert(a);
      for (const sp of splits) { const mid = addVert(sp.at); link(prev, mid); prev = mid; }
      link(prev, addVert(b));
    }
  }
  return { verts, edges, adj, edgeGrid };
}

export function tramTrackGraph(map: CityMap): TramTrackGraph {
  let cached = graphCache.get(map);
  if (!cached) graphCache.set(map, (cached = buildTramTrackGraph(map)));
  return cached;
}

// A stop's pin for one direction takes the right-hand track of a double track: the rails within this reach of the
// stop that run along the travel direction (a cosine of at least SIDE_ALIGN) are the stop's tracks.
const SIDE_REACH = 2.8;
const SIDE_ALIGN = 0.7;

/**
 * The rail point nearest `target`; with a travel `heading`, the right-most of the rails along it near the stop
 * instead, so the two directions of a double-tracked line each keep their own track and never meet head-on.
 */
export function pinToRail(graph: TramTrackGraph, target: Point2, heading?: Point2, maxReach = 20): RailPin | null {
  const span = Math.ceil(maxReach / GRID_CELL), cx = Math.floor(target[0] / GRID_CELL), cz = Math.floor(target[1] / GRID_CELL);
  const seen = new Set<number>();
  let bestDist = maxReach + 1e-6, bestPin: RailPin | null = null, bestRight = -Infinity, sidePin: RailPin | null = null;
  for (let dx = -span; dx <= span; dx++) {
    for (let dz = -span; dz <= span; dz++) {
      for (const edgeIdx of graph.edgeGrid.get(cellKey(cx + dx, cz + dz)) ?? []) {
        if (seen.has(edgeIdx)) continue;
        seen.add(edgeIdx);
        const edge = graph.edges[edgeIdx]!, pa = graph.verts[edge.u]!, pb = graph.verts[edge.v]!;
        const hit = projectOnSegment(target, pa, pb);
        const du = Math.hypot(hit.at[0] - pa[0], hit.at[1] - pa[1]), dv = Math.hypot(hit.at[0] - pb[0], hit.at[1] - pb[1]);
        const pin = (): RailPin => ({ at: hit.at, u: edge.u, v: edge.v, du, dv, exactVert: du < 1e-3 ? edge.u : dv < 1e-3 ? edge.v : undefined });
        if (hit.distance < bestDist) { bestDist = hit.distance; bestPin = pin(); }
        if (!heading || hit.distance > SIDE_REACH) continue;
        const along = Math.abs((pb[0] - pa[0]) * heading[0] + (pb[1] - pa[1]) * heading[1]) / edge.len;
        const right = (hit.at[0] - target[0]) * -heading[1] + (hit.at[1] - target[1]) * heading[0];
        if (along >= SIDE_ALIGN && right > bestRight) { bestRight = right; sidePin = pin(); }
      }
    }
  }
  return sidePin ?? bestPin;
}

/**
 * The shortest way along the rails from one pin to another, no longer than `maxLength`, or null. A tram changes
 * track at a terminus this way: back over a crossover or round a loop.
 */
export function railConnector(graph: TramTrackGraph, from: RailPin, to: RailPin, maxLength: number): Point2[] | null {
  const gap = Math.hypot(to.at[0] - from.at[0], to.at[1] - from.at[1]);
  if (gap < 1e-3) return [from.at];
  if ((from.u === to.u && from.v === to.v) || (from.u === to.v && from.v === to.u)) return [from.at, to.at];
  const n = graph.verts.length, dist = new Map<number, number>(), prev = new Map<number, number>(), heap: [number, number][] = [];
  const seed = (u: number, d: number): void => { if (d < (dist.get(u) ?? Infinity)) { dist.set(u, d); prev.set(u, -1); heapPush(heap, d, u); } };
  if (from.exactVert !== undefined) seed(from.exactVert, 0);
  else { seed(from.u, from.du); seed(from.v, from.dv); }
  const goal = to.exactVert !== undefined ? new Map([[to.exactVert, 0]]) : new Map([[to.u, to.du], [to.v, to.dv]]);
  let best = maxLength, bestVert = -1;
  const done = new Uint8Array(n);
  while (heap.length) {
    const [d, u] = heapPop(heap);
    if (done[u]) continue;
    if (d >= best) break;
    done[u] = 1;
    const tail = goal.get(u);
    if (tail !== undefined && d + tail < best) { best = d + tail; bestVert = u; }
    for (const e of graph.adj[u]!) if (!done[e.to] && d + e.len < (dist.get(e.to) ?? Infinity)) {
      dist.set(e.to, d + e.len); prev.set(e.to, u); heapPush(heap, d + e.len, e.to);
    }
  }
  if (bestVert < 0) return null;
  const path: Point2[] = [];
  for (let x = bestVert; x !== -1; x = prev.get(x)!) path.push(graph.verts[x]!);
  path.reverse();
  if (Math.hypot(path[0]![0] - from.at[0], path[0]![1] - from.at[1]) > 1e-3) path.unshift(from.at);
  if (Math.hypot(path.at(-1)![0] - to.at[0], path.at(-1)![1] - to.at[1]) > 1e-3) path.push(to.at);
  return path;
}

/** The unit direction of travel along a polyline at its start or end, or undefined when it has no length. */
export function headingAt(points: readonly Point2[], atEnd: boolean): Point2 | undefined {
  for (let i = 0; i + 1 < points.length; i++) {
    const a = atEnd ? points[points.length - 2 - i]! : points[i]!, b = atEnd ? points[points.length - 1 - i]! : points[i + 1]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len > 1e-4) return [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  }
  return undefined;
}

export function heapPush(heap: [number, number][], d: number, u: number): void {
  heap.push([d, u]);
  for (let i = heap.length - 1; i > 0;) {
    const p = (i - 1) >> 1;
    if (heap[p]![0] <= heap[i]![0]) break;
    const tmp = heap[p]!; heap[p] = heap[i]!; heap[i] = tmp;
    i = p;
  }
}

export function heapPop(heap: [number, number][]): [number, number] {
  const top = heap[0]!, last = heap.pop()!;
  if (heap.length) {
    heap[0] = last;
    for (let i = 0;;) {
      let s = i;
      const l = 2 * i + 1, r = 2 * i + 2;
      if (l < heap.length && heap[l]![0] < heap[s]![0]) s = l;
      if (r < heap.length && heap[r]![0] < heap[s]![0]) s = r;
      if (s === i) break;
      const tmp = heap[i]!; heap[i] = heap[s]!; heap[s] = tmp;
      i = s;
    }
  }
  return top;
}
