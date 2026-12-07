// Traces real-city tram circuits directly onto the drawn OSM surface tram rail graph (`map.rails`
// with `kind === "tram"` and non-tunnel flags) so trams stay squarely on the drawn steel rails
// through straight streets, curves, junctions and turnouts in every city. Pure layout geometry.
import type { CityMap } from "./city-map-data.ts";
import { projectOnSegment } from "./city-map-plane.ts";
import { drawnRailPoints, isTramTrack } from "./city-rail-drawn.ts";
import type { DecodedTransitStop } from "./city-transit-format.ts";
import { sliceLineSegments } from "./city-transit-hubs.ts";
import type { Point2 } from "./street-path-types.ts";

// Vertex merge: tracks share a node at exactly the same point (a mapped node, or the middle of the curve two tracks
// meet end to end), while two branches curving out of one switch run only centimetres apart at first.
const VERTEX_MERGE = 0.005;
// T-junction split distance when one rail polyline's endpoint meets another rail segment's interior (turnouts/switches).
const SPLIT_REACH = 0.25;
const GRID_CELL = 4;
// Simplification tolerance (under a centimetre) drops only points in line, so the path keeps every point of the drawn curve.
const TRAM_SIMPLIFY_TOL = 0.005;

interface RailEdge { readonly u: number; readonly v: number; readonly len: number }
interface AdjEdge { readonly to: number; readonly len: number }
interface TramTrackGraph {
  readonly verts: readonly Point2[];
  readonly edges: readonly RailEdge[];
  readonly adj: readonly (readonly AdjEdge[])[];
  readonly edgeGrid: ReadonlyMap<number, readonly number[]>;
}
interface RailPin {
  readonly at: Point2; readonly u: number; readonly v: number;
  readonly du: number; readonly dv: number; readonly exactVert?: number | undefined;
}
export interface TracedTramCircuit { readonly forward: Point2[][]; readonly reverse: Point2[][] }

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

function tramTrackGraph(map: CityMap): TramTrackGraph {
  let cached = graphCache.get(map);
  if (!cached) graphCache.set(map, (cached = buildTramTrackGraph(map)));
  return cached;
}

function pinToRail(graph: TramTrackGraph, target: Point2, maxReach = 20): RailPin | null {
  const span = Math.ceil(maxReach / GRID_CELL), cx = Math.floor(target[0] / GRID_CELL), cz = Math.floor(target[1] / GRID_CELL);
  const seen = new Set<number>();
  let bestDist = maxReach + 1e-6, bestPin: RailPin | null = null;
  for (let dx = -span; dx <= span; dx++) {
    for (let dz = -span; dz <= span; dz++) {
      for (const edgeIdx of graph.edgeGrid.get(cellKey(cx + dx, cz + dz)) ?? []) {
        if (seen.has(edgeIdx)) continue;
        seen.add(edgeIdx);
        const edge = graph.edges[edgeIdx]!, pa = graph.verts[edge.u]!, pb = graph.verts[edge.v]!;
        const hit = projectOnSegment(target, pa, pb);
        if (hit.distance < bestDist) {
          bestDist = hit.distance;
          const du = Math.hypot(hit.at[0] - pa[0], hit.at[1] - pa[1]), dv = Math.hypot(hit.at[0] - pb[0], hit.at[1] - pb[1]);
          bestPin = { at: hit.at, u: edge.u, v: edge.v, du, dv, exactVert: du < 1e-3 ? edge.u : dv < 1e-3 ? edge.v : undefined };
        }
      }
    }
  }
  return bestPin;
}

function projectOntoGuide(p: Point2, guide: readonly Point2[]): { distance: number; dirX: number; dirZ: number; signedRight: number } {
  let distance = Infinity, dirX = 1, dirZ = 0, signedRight = 0;
  for (let i = 0; i + 1 < guide.length; i++) {
    const a = guide[i]!, b = guide[i + 1]!, hit = projectOnSegment(p, a, b);
    if (hit.distance < distance) {
      distance = hit.distance;
      const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
      dirX = dx / len; dirZ = dz / len;
      signedRight = (p[0] - hit.at[0]) * -dirZ + (p[1] - hit.at[1]) * dirX;
    }
  }
  return { distance, dirX, dirZ, signedRight };
}

function heapPush(heap: [number, number][], d: number, u: number): void {
  heap.push([d, u]);
  for (let i = heap.length - 1; i > 0;) {
    const p = (i - 1) >> 1;
    if (heap[p]![0] <= heap[i]![0]) break;
    const tmp = heap[p]!; heap[p] = heap[i]!; heap[i] = tmp;
    i = p;
  }
}

function heapPop(heap: [number, number][]): [number, number] {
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

function routeBetweenPins(
  graph: TramTrackGraph,
  start: RailPin,
  end: RailPin,
  guide: readonly Point2[],
  preferRight: boolean,
  corridorDist: number,
): Point2[] | null {
  const sameEdge = (start.u === end.u && start.v === end.v) || (start.u === end.v && start.v === end.u);
  if (sameEdge && Math.hypot(end.at[0] - start.at[0], end.at[1] - start.at[1]) < 40) return [start.at, end.at];
  const { verts, adj } = graph, n = verts.length;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of guide) {
    if (p[0] < minX) minX = p[0]; if (p[0] > maxX) maxX = p[0];
    if (p[1] < minZ) minZ = p[1]; if (p[1] > maxZ) maxZ = p[1];
  }
  minX -= corridorDist + 4; maxX += corridorDist + 4; minZ -= corridorDist + 4; maxZ += corridorDist + 4;

  const dist = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), vis = new Uint8Array(n);
  const heap: [number, number][] = [];
  if (start.exactVert !== undefined) {
    dist[start.exactVert] = 0; heapPush(heap, 0, start.exactVert);
  } else {
    dist[start.u] = start.du; heapPush(heap, start.du, start.u);
    if (start.v !== start.u) { dist[start.v] = start.dv; heapPush(heap, start.dv, start.v); }
  }

  let bestEndCost = Infinity, bestEndVert = -1;
  const checkGoal = (u: number, cost: number): void => {
    if (end.exactVert !== undefined) {
      if (u === end.exactVert && cost < bestEndCost) { bestEndCost = cost; bestEndVert = u; }
      return;
    }
    if (u === end.u && cost + end.du < bestEndCost) { bestEndCost = cost + end.du; bestEndVert = u; }
    if (u === end.v && cost + end.dv < bestEndCost) { bestEndCost = cost + end.dv; bestEndVert = u; }
  };

  while (heap.length) {
    const [curD, u] = heapPop(heap);
    if (vis[u]) continue;
    if (curD >= bestEndCost) break;
    vis[u] = 1;
    checkGoal(u, curD);
    if (end.exactVert !== undefined && u === end.exactVert) break;

    const pu = verts[u]!, fromIdx = prev[u]!;
    const prevPt = fromIdx !== -1 ? verts[fromIdx]! : start.exactVert === undefined ? start.at : undefined;
    let inX = 0, inZ = 0, hasIn = false;
    if (prevPt) {
      const ix = pu[0] - prevPt[0], iz = pu[1] - prevPt[1], il = Math.hypot(ix, iz);
      if (il > 1e-4) { inX = ix / il; inZ = iz / il; hasIn = true; }
    }

    for (const e of adj[u]!) {
      const v = e.to;
      if (vis[v]) continue;
      const pv = verts[v]!;
      if (pv[0] < minX || pv[0] > maxX || pv[1] < minZ || pv[1] > maxZ) continue;
      const proj = projectOntoGuide([(pu[0] + pv[0]) / 2, (pu[1] + pv[1]) / 2], guide);
      if (proj.distance > corridorDist) continue;
      const latPen = preferRight
        ? proj.signedRight >= 0.5 && proj.signedRight <= 2.8 ? Math.abs(proj.signedRight - 1.35) * 0.1
          : proj.distance < 0.5 ? 0.35 : proj.distance * 2.0
        : proj.distance * 3.0;
      const ex = (pv[0] - pu[0]) / e.len, ez = (pv[1] - pu[1]) / e.len;
      const dirPen = ex * proj.dirX + ez * proj.dirZ < -0.3 ? 3.0 : 0;
      const turnPen = hasIn && inX * ex + inZ * ez < -0.5 ? 40 : 0;
      const nd = curD + e.len * (1 + latPen + dirPen) + turnPen;
      if (nd < dist[v]!) { dist[v] = nd; prev[v] = u; heapPush(heap, nd, v); }
    }
  }

  if (bestEndVert < 0) return null;
  const path: Point2[] = [];
  for (let x = bestEndVert; x !== -1; x = prev[x]!) path.push(verts[x]!);
  path.reverse();
  if (Math.hypot(path[0]![0] - start.at[0], path[0]![1] - start.at[1]) > 1e-3) path.unshift(start.at);
  if (Math.hypot(path.at(-1)![0] - end.at[0], path.at(-1)![1] - end.at[1]) > 1e-3) path.push(end.at);
  return path;
}

function simplifyTramRun(points: readonly Point2[], tol: number): Point2[] {
  if (points.length <= 2) return [...points];
  const first = points[0]!, last = points.at(-1)!;
  let maxD = 0, idx = 0;
  for (let i = 1; i + 1 < points.length; i++) {
    const d = projectOnSegment(points[i]!, first, last).distance;
    if (d > maxD) { maxD = d; idx = i; }
  }
  if (maxD > tol) {
    const left = simplifyTramRun(points.slice(0, idx + 1), tol);
    const right = simplifyTramRun(points.slice(idx), tol);
    return [...left.slice(0, -1), ...right];
  }
  return [first, last];
}

function sliceAnchored(points: readonly Point2[], stops: readonly DecodedTransitStop[]): Point2[][] {
  const cum: number[] = [0];
  for (let i = 1; i < points.length; i++) {
    cum.push(cum[i - 1]! + Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]));
  }
  const totalLen = cum.at(-1) ?? 0;
  const stopDist: number[] = [0];
  let minD = 0;
  for (let s = 1; s + 1 < stops.length; s++) {
    const target = stops[s]!.at;
    let bestD = minD, bestDist = Infinity;
    for (let i = 0; i + 1 < points.length; i++) {
      const hit = projectOnSegment(target, points[i]!, points[i + 1]!);
      const along = cum[i]! + hit.t * (cum[i + 1]! - cum[i]!);
      if (along + 0.05 < minD) continue;
      if (hit.distance < bestDist) { bestDist = hit.distance; bestD = Math.max(minD, along); }
    }
    stopDist.push(Number.isFinite(bestDist) ? bestD : minD);
    minD = stopDist.at(-1)!;
  }
  stopDist.push(totalLen);

  const pointAt = (d: number): Point2 => {
    if (d <= 0) return points[0]!;
    if (d >= totalLen) return points.at(-1)!;
    for (let i = 0; i + 1 < points.length; i++) {
      if (d <= cum[i + 1]!) {
        const span = cum[i + 1]! - cum[i]!, t = span > 0 ? (d - cum[i]!) / span : 0;
        const a = points[i]!, b = points[i + 1]!;
        return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      }
    }
    return points.at(-1)!;
  };

  const segments: Point2[][] = [];
  for (let s = 0; s + 1 < stops.length; s++) {
    const d0 = stopDist[s]!, d1 = stopDist[s + 1]!, seg: Point2[] = [pointAt(d0)];
    for (let i = 1; i + 1 < points.length; i++) if (cum[i]! > d0 + 0.05 && cum[i]! < d1 - 0.05) seg.push(points[i]!);
    seg.push(pointAt(d1));
    segments.push(simplifyTramRun(seg, TRAM_SIMPLIFY_TOL));
  }
  return segments;
}

/** Traces forward and reverse inter-stop segments for a tram line directly along the drawn surface tram rail graph. */
export function traceTramCircuitOnRails(
  map: CityMap,
  linePoints: readonly Point2[],
  stops: readonly DecodedTransitStop[],
): TracedTramCircuit | null {
  if (stops.length < 2 || linePoints.length < 2) return null;
  const graph = tramTrackGraph(map);
  if (!graph.edges.length) return null;

  const rawGuides = sliceLineSegments(linePoints, stops, 0);
  const stopPins: (RailPin | null)[] = [];
  for (let i = 0; i < stops.length; i++) {
    stopPins.push(pinToRail(graph, i === 0 ? rawGuides[0]![0]! : rawGuides[i - 1]!.at(-1)!));
  }
  if (stopPins.some((p) => !p)) return null;

  const forward: Point2[][] = [];
  for (let i = 0; i < rawGuides.length; i++) {
    const guide = rawGuides[i]!, a = stopPins[i]!, b = stopPins[i + 1]!;
    const traced = routeBetweenPins(graph, a, b, guide, false, 16) ?? routeBetweenPins(graph, a, b, guide, false, 40);
    if (!traced) return null;
    forward.push(simplifyTramRun(traced, TRAM_SIMPLIFY_TOL));
  }

  const startPin = stopPins[0]!, endPin = stopPins.at(-1)!, revGuide = [...linePoints].reverse();
  const revFull = routeBetweenPins(graph, endPin, startPin, revGuide, true, 18)
    ?? routeBetweenPins(graph, endPin, startPin, revGuide, true, 40);
  const reverse = revFull
    ? sliceAnchored(revFull, [...stops].reverse())
    : [...forward].reverse().map((seg) => [...seg].reverse());
  return { forward, reverse };
}
