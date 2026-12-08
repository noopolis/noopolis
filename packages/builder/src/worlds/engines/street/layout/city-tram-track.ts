// Traces real-city tram circuits directly onto the drawn OSM surface tram rail graph (`map.rails`
// with `kind === "tram"` and non-tunnel flags) so trams stay squarely on the drawn steel rails
// through straight streets, curves, junctions and turnouts in every city. Pure layout geometry.
import type { CityMap } from "./city-map-data.ts";
import { projectOnSegment } from "./city-map-plane.ts";
import {
  headingAt, heapPop, heapPush, pinToRail, railConnector, tramTrackGraph, type RailPin, type TramTrackGraph,
} from "./city-tram-graph.ts";
import type { DecodedTransitStop } from "./city-transit-format.ts";
import { sliceLineSegments } from "./city-transit-hubs.ts";
import type { Point2 } from "./street-path-types.ts";

// Simplification tolerance (under a centimetre) drops only points in line, so the path keeps every point of the drawn curve.
const TRAM_SIMPLIFY_TOL = 0.005;

export interface TracedTramCircuit { readonly forward: Point2[][]; readonly reverse: Point2[][] }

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

// The opposite direction pays this much more a unit of length on a track the first direction runs on, so it keeps
// to the other track of a double track and shares rails only where the line is single-tracked.
const SHARED_TRACK_PENALTY = 4;

/** The rail edges one direction of a line runs on (`used`) and those the other direction steers off (`avoid`). */
interface RailUse { readonly used: Set<number>; readonly avoid: ReadonlySet<number> }
const edgeKey = (a: number, b: number, n: number): number => Math.min(a, b) * n + Math.max(a, b);

function routeBetweenPins(
  graph: TramTrackGraph,
  start: RailPin,
  end: RailPin,
  guide: readonly Point2[],
  preferRight: boolean,
  corridorDist: number,
  tracks?: RailUse,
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
      const sharePen = tracks?.avoid.has(edgeKey(u, v, n)) ? SHARED_TRACK_PENALTY : 0;
      const nd = curD + e.len * (1 + latPen + dirPen + sharePen) + turnPen;
      if (nd < dist[v]!) { dist[v] = nd; prev[v] = u; heapPush(heap, nd, v); }
    }
  }

  if (bestEndVert < 0) return null;
  const path: Point2[] = [];
  for (let x = bestEndVert; x !== -1; x = prev[x]!) {
    path.push(verts[x]!);
    if (tracks && prev[x]! !== -1) tracks.used.add(edgeKey(x, prev[x]!, n));
  }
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

/**
 * Traces forward and reverse inter-stop segments for a tram line directly along the drawn surface tram rail graph.
 * Each direction keeps to the right-hand track where the line is double-tracked; a line whose sided trace fails
 * falls back to the nearest rails for both directions. At each terminus the run that arrives on one track joins the
 * run that leaves on the other along the rails, so the circuit is one unbroken line on the drawn track.
 */
export function traceTramCircuitOnRails(
  map: CityMap,
  linePoints: readonly Point2[],
  stops: readonly DecodedTransitStop[],
): TracedTramCircuit | null {
  if (stops.length < 2 || linePoints.length < 2) return null;
  const graph = tramTrackGraph(map);
  if (!graph.edges.length) return null;

  const rawGuides = sliceLineSegments(linePoints, stops, 0);
  const stopAt = (i: number): Point2 => (i === 0 ? rawGuides[0]![0]! : rawGuides[i - 1]!.at(-1)!);
  const headings = stops.map((_, i) => (i === 0 ? headingAt(rawGuides[0]!, false) : headingAt(rawGuides[i - 1]!, true)));
  const pinsFor = (sign: number): (RailPin | null)[] => stops.map((_, i) => {
    const h = headings[i];
    return pinToRail(graph, stopAt(i), h && sign ? [h[0] * sign, h[1] * sign] : undefined);
  });
  return traceCircuit(graph, linePoints, stops, rawGuides, pinsFor(1), pinsFor(-1), true)
    ?? traceCircuit(graph, linePoints, stops, rawGuides, pinsFor(0), pinsFor(0), false);
}

// Longest way round a terminus a tram takes to change track, in units (about 290 m): a crossover or a turning loop.
export const TERMINUS_REACH = 120;

/**
 * The return run with the way along the rails from the outbound run's last pin onto it and from it to the outbound
 * first pin. A terminus whose tracks the drawn rails do not join that near is where the line runs off the map.
 */
function joinTermini(graph: TramTrackGraph, run: readonly Point2[], arrived: RailPin, leaves: RailPin, ends: RailPin,
  departs: RailPin): Point2[] {
  const turn = railConnector(graph, arrived, leaves, TERMINUS_REACH), back = railConnector(graph, ends, departs, TERMINUS_REACH);
  return [...turn?.slice(0, -1) ?? [], ...run, ...back?.slice(1) ?? []];
}

function traceCircuit(
  graph: TramTrackGraph,
  linePoints: readonly Point2[],
  stops: readonly DecodedTransitStop[],
  rawGuides: readonly Point2[][],
  forwardPins: readonly (RailPin | null)[],
  reversePins: readonly (RailPin | null)[],
  sided: boolean,
): TracedTramCircuit | null {
  if (forwardPins.some((p) => !p) || reversePins.some((p) => !p)) return null;
  const forward: Point2[][] = [], forwardTracks: RailUse = { used: new Set(), avoid: new Set() };
  for (let i = 0; i < rawGuides.length; i++) {
    const guide = rawGuides[i]!, a = forwardPins[i]!, b = forwardPins[i + 1]!;
    const traced = routeBetweenPins(graph, a, b, guide, sided, 16, forwardTracks)
      ?? routeBetweenPins(graph, a, b, guide, sided, 40, forwardTracks);
    if (!traced) return null;
    forward.push(simplifyTramRun(traced, TRAM_SIMPLIFY_TOL));
  }

  const startPin = reversePins[0]!, endPin = reversePins.at(-1)!, revGuide = [...linePoints].reverse();
  const reverseTracks: RailUse | undefined = sided ? { used: new Set(), avoid: forwardTracks.used } : undefined;
  const revFull = routeBetweenPins(graph, endPin, startPin, revGuide, true, 18, reverseTracks)
    ?? routeBetweenPins(graph, endPin, startPin, revGuide, true, 40, reverseTracks);
  if (!revFull && sided) return null;
  const circuit = revFull && joinTermini(graph, revFull, forwardPins[forwardPins.length - 1]!, endPin, startPin, forwardPins[0]!);
  const reverse = circuit
    ? sliceAnchored(circuit, [...stops].reverse())
    : [...forward].reverse().map((seg) => [...seg].reverse());
  return { forward, reverse };
}
