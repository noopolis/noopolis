// Directed road-route chaining for street traffic: builds C1-smoothed lane curves directly from
// the session road graph and links every open route endpoint to its connecting street so live
// through-traffic continues across intersections instead of fading out in view.
import type { SessionTrafficRoadMeta } from "./city-traffic-codec.ts";
import { buildSmoothedLaneCurve, sampleSmoothedLaneCurve } from "./street-road-curves.ts";
import type { RouteSignalStop } from "./street-signal-queue.ts";

export type RoadDriveSide = "left" | "right";

export interface RouteContinuation {
  readonly route: number;
  readonly dist: number;
}

export interface ViewRoadRoute {
  readonly index: number; readonly points: Float32Array; readonly cumLen: Float32Array;
  readonly headings?: Float32Array | undefined; readonly length: number;
  // Its length as through traffic takes it: a side street counts by its share.
  readonly busy: number; readonly open?: boolean | undefined;
  readonly next?: RouteContinuation | undefined;
  readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number;
  readonly signals: readonly RouteSignalStop[];
}

interface ParsedRoad {
  readonly rawNodes: number[]; readonly nodeCount: number; readonly edgeCount: number;
  readonly outEdges: number[][]; readonly inDeg: Int32Array; readonly edgeFrom: Int32Array; readonly edgeTo: Int32Array;
  readonly edgeOff: Float32Array; readonly edgeLen: Float32Array; readonly edgeUx: Float32Array; readonly edgeUz: Float32Array;
  readonly kerbRadiusU: number; readonly mergeTaperRatio: number;
}

/** The longest hole (scene units, 29 m) in a mapped street that cars drive straight across. */
const STREET_GAP = 12;

/** Adds the missing piece where a street stops dead and goes on in the same line a few metres further. */
function bridgeGaps(nodes: readonly number[], links: number[], offsets: number[] | undefined): void {
  const from = new Map<number, number>(), into = new Map<number, number>();
  for (let e = 0; e < links.length; e += 2) { from.set(links[e]!, e); into.set(links[e + 1]!, e); }
  const way = (a: number, b: number): [number, number, number] => {
    const dx = nodes[b * 2]! - nodes[a * 2]!, dz = nodes[b * 2 + 1]! - nodes[a * 2 + 1]!, len = Math.hypot(dx, dz) || 1;
    return [dx / len, dz / len, len];
  };
  for (const [end, last] of into) {
    if (from.has(end)) continue;
    const [ux, uz] = way(links[last]!, end);
    let start = -1, nearest = STREET_GAP;
    for (const [node, first] of from) {
      if (into.has(node)) continue;
      const [gx, gz, gap] = way(end, node), [nx, nz] = way(node, links[first + 1]!);
      if (gap < nearest && ux * gx + uz * gz > .95 && ux * nx + uz * nz > .95) { nearest = gap; start = node; }
    }
    if (start >= 0) { links.push(end, start); offsets?.push(offsets[last / 2] ?? 0); }
  }
}

function parseRoad(road: SessionTrafficRoadMeta | undefined, scale: number, bridge: boolean): ParsedRoad | null {
  if (!road?.nodes || !road.links) return null;
  const rawNodes = road.nodes.split(",").map(Number), rawLinks = road.links.split(",").map(Number);
  const rawOffsets = road.offsets ? road.offsets.split(",").map(Number) : undefined;
  if (rawNodes.length < 4 || rawLinks.length < 2) return null;
  if (bridge) bridgeGaps(rawNodes, rawLinks, rawOffsets);
  const nodeCount = rawNodes.length >> 1, edgeCount = rawLinks.length >> 1;
  const defaultOff = 0.56 * scale, kerbRadiusU = road.kerbRadiusU ?? 1.875, mergeTaperRatio = road.mergeTaperRatio ?? 4.5;
  const outEdges: number[][] = Array.from({ length: nodeCount }, () => []);
  const inDeg = new Int32Array(nodeCount), edgeFrom = new Int32Array(edgeCount), edgeTo = new Int32Array(edgeCount);
  const edgeOff = new Float32Array(edgeCount), edgeLen = new Float32Array(edgeCount), edgeUx = new Float32Array(edgeCount), edgeUz = new Float32Array(edgeCount);
  for (let e = 0; e < edgeCount; e++) {
    const f = rawLinks[e * 2]!, t = rawLinks[e * 2 + 1]!;
    if (f < 0 || f >= nodeCount || t < 0 || t >= nodeCount || f === t) continue;
    const dx = rawNodes[t * 2]! - rawNodes[f * 2]!, dz = rawNodes[t * 2 + 1]! - rawNodes[f * 2 + 1]!, len = Math.hypot(dx, dz);
    if (len < 1e-4) continue;
    edgeFrom[e] = f; edgeTo[e] = t; edgeLen[e] = len; edgeUx[e] = dx / len; edgeUz[e] = dz / len;
    const o = rawOffsets?.[e]; edgeOff[e] = o !== undefined && Number.isFinite(o) ? o : defaultOff;
    outEdges[f]!.push(e); inDeg[t]!++;
  }
  return { rawNodes, nodeCount, edgeCount, outEdges, inDeg, edgeFrom, edgeTo, edgeOff, edgeLen, edgeUx, edgeUz, kerbRadiusU, mergeTaperRatio };
}

/** The distance along a route, within 30 units of a first guess, that lies nearest to a spot. */
function nearestTo(route: ViewRoadRoute, guess: number, x: number, z: number): number {
  let best = guess, near = Infinity;
  for (let d = Math.max(0, guess - 30); d <= Math.min(route.length, guess + 30); d += .5) {
    const [px, , pz] = sampleSmoothedLaneCurve(route.points, route.cumLen, route.headings!, d), away = Math.hypot(px - x, pz - z);
    if (away < near) { near = away; best = d; }
  }
  return best;
}

interface RoadChains {
  routes: ViewRoadRoute[];
  totalLength: number;
  /** Route covering each directed link, or -1 if omitted. Gap bridges follow the original links. */
  edgeRoute: Readonly<Int32Array>;
}

function buildChains(
  road: SessionTrafficRoadMeta | undefined, driveSide: RoadDriveSide, scale: number, linkContinuations: boolean,
): RoadChains {
  const g = parseRoad(road, scale, linkContinuations);
  if (!g) return { routes: [], totalLength: 0, edgeRoute: new Int32Array() };
  const { rawNodes, edgeCount, outEdges, inDeg, edgeFrom, edgeTo, edgeOff, edgeLen, edgeUx, edgeUz, kerbRadiusU, mergeTaperRatio } = g;
  const used = new Uint8Array(edgeCount);
  const edgeRoute = new Int32Array(edgeCount).fill(-1);
  const edgeStartDist = new Float32Array(edgeCount);
  const lastEdges: number[] = [];
  const routes: ViewRoadRoute[] = [];
  let totalLength = 0;

  const pushRoute = (nodeSeq: readonly number[], edgeSeq: readonly number[]): void => {
    if (nodeSeq.length < 2) return;
    const coords: [number, number][] = nodeSeq.map((n) => [rawNodes[n * 2]!, rawNodes[n * 2 + 1]!]);
    const curve = buildSmoothedLaneCurve(coords, edgeSeq.map((e) => edgeOff[e]!), driveSide, kerbRadiusU, mergeTaperRatio, linkContinuations);
    if (!curve || curve.length < 4) return;
    let way = 0, busy = 0;
    for (let i = 0; i < edgeSeq.length; i++) {
      const [a, b] = [coords[i]!, coords[i + 1]!], piece = Math.hypot(b[0] - a[0], b[1] - a[1]);
      way += piece; busy += piece * (road!.sides?.[edgeSeq[i]!] === "1" ? road!.sideShare ?? 1 : 1);
    }
    const stops: RouteSignalStop[] = [];
    for (let i = 0; i < nodeSeq.length; i++) {
      const sigIdx = road!.signalNodes?.[nodeSeq[i]!], dist = curve.nodeDist[i] ?? 0;
      if (sigIdx !== undefined && dist > 2.5) stops.push({ dist, signalIdx: sigIdx });
    }
    const rIdx = routes.length;
    for (let i = 0; i < edgeSeq.length; i++) {
      const e = edgeSeq[i]!;
      edgeRoute[e] = rIdx;
      edgeStartDist[e] = curve.nodeDist[i] ?? 0;
    }
    const pLen = curve.points.length;
    const open = pLen >= 4 && Math.hypot(curve.points[0]! - curve.points[pLen - 2]!, curve.points[1]! - curve.points[pLen - 1]!) > .5;
    routes.push({
      index: rIdx, points: curve.points, cumLen: curve.cumLen, headings: curve.headings,
      length: curve.length, busy: curve.length * busy / Math.max(1e-6, way), open,
      minX: curve.minX, maxX: curve.maxX, minZ: curve.minZ, maxZ: curve.maxZ, signals: stops,
    });
    lastEdges.push(edgeSeq[edgeSeq.length - 1]!);
    totalLength += curve.length;
  };

  interface Chain { nodes: number[]; edges: number[] }
  const chains: Chain[] = [];
  const turnDot = (a: number, b: number): number => edgeUx[a]! * edgeUx[b]! + edgeUz[a]! * edgeUz[b]!;
  // Joins each chain to one that starts where it ends, straightest first: a car stays on one route for the whole way,
  // so where it is follows from the clock alone.
  const joinChains = (): void => {
    const joins: { dot: number; a: Chain; b: Chain }[] = [], starts = new Map<number, Chain[]>();
    for (const b of chains) { const list = starts.get(b.nodes[0]!); if (list) list.push(b); else starts.set(b.nodes[0]!, [b]); }
    for (const a of chains) for (const b of starts.get(a.nodes.at(-1)!) ?? []) joins.push({ dot: turnDot(a.edges.at(-1)!, b.edges[0]!), a, b });
    joins.sort((p, q) => q.dot - p.dot);
    const next = new Map<Chain, Chain>(), taken = new Set<Chain>();
    for (const { dot, a, b } of joins) if (dot > -.25 && !next.has(a) && !taken.has(b)) { next.set(a, b); taken.add(b); }
    const done = new Set<Chain>(), joined: Chain[] = [];
    const follow = (first: Chain): void => {
      const way: Chain = { nodes: [first.nodes[0]!], edges: [] };
      for (let c: Chain | undefined = first; c && !done.has(c); c = next.get(c)) { done.add(c); way.nodes.push(...c.nodes.slice(1)); way.edges.push(...c.edges); }
      // A ring starts on its straightest node, so its seam does not show.
      if (taken.has(first)) {
        let seam = 0, best = -Infinity;
        way.edges.forEach((e, i) => { const d = turnDot(way.edges.at(i - 1)!, e) - Math.abs(edgeOff[way.edges.at(i - 1)!]! - edgeOff[e]!); if (d > best) { best = d; seam = i; } });
        way.edges.push(...way.edges.splice(0, seam));
        way.nodes = [edgeFrom[way.edges[0]!]!, ...way.edges.map((e) => edgeTo[e]!)];
      }
      joined.push(way);
    };
    for (const c of chains) if (!taken.has(c)) follow(c);
    for (const c of chains) if (!done.has(c)) follow(c);
    chains.splice(0, chains.length, ...joined);
  };

  const traceEdge = (startEdge: number): void => {
    used[startEdge] = 1;
    const seq = [edgeFrom[startEdge]!, edgeTo[startEdge]!], edges = [startEdge], visitedNodes = new Set<number>(seq);
    let prevNode = seq[0]!, curNode = seq[1]!;
    for (let hop = 0; hop < 80; hop++) {
      const px = rawNodes[prevNode * 2]!, pz = rawNodes[prevNode * 2 + 1]!;
      const cx = rawNodes[curNode * 2]!, cz = rawNodes[curNode * 2 + 1]!, h1 = Math.atan2(cz - pz, cx - px);
      let bestEdge = -1, bestDot = -0.25;
      for (const e of outEdges[curNode]!) {
        if (used[e]) continue;
        const nxt = edgeTo[e]!;
        if (nxt === prevNode) continue;
        const dot = Math.cos(Math.atan2(rawNodes[nxt * 2 + 1]! - cz, rawNodes[nxt * 2]! - cx) - h1);
        if (dot > bestDot) { bestDot = dot; bestEdge = e; }
      }
      if (bestEdge < 0) break;
      const nxt = edgeTo[bestEdge]!;
      used[bestEdge] = 1; seq.push(nxt); edges.push(bestEdge);
      if (visitedNodes.has(nxt)) break;
      visitedNodes.add(nxt); prevNode = curNode; curNode = nxt;
    }
    chains.push({ nodes: seq, edges });
  };

  for (let e = 0; e < edgeCount; e++) if (!used[e] && edgeLen[e]! > 0 && (inDeg[edgeFrom[e]!]! !== 1 || outEdges[edgeFrom[e]!]!.length !== 1)) traceEdge(e);
  for (let e = 0; e < edgeCount; e++) if (!used[e] && edgeLen[e]! > 0) traceEdge(e);

  if (linkContinuations) joinChains();
  for (const { nodes, edges } of chains) pushRoute(nodes, edges);

  if (linkContinuations) {
    const pickAt = (node: number, prevN: number, ux: number, uz: number): number => {
      let bestE = -1, bestDot = -1.1, revE = -1;
      for (const nxt of outEdges[node]!) {
        const tgt = edgeRoute[nxt]!;
        if (tgt >= 0) {
          if (edgeTo[nxt] === prevN) { revE = nxt; continue; }
          const dot = ux * edgeUx[nxt]! + uz * edgeUz[nxt]!;
          if (dot > bestDot) { bestDot = dot; bestE = nxt; }
        } else if (edgeLen[nxt]! < 5) {
          for (const hop of outEdges[edgeTo[nxt]!]!) {
            if (edgeRoute[hop]! < 0 || edgeTo[hop] === node) continue;
            const dot = ux * edgeUx[hop]! + uz * edgeUz[hop]!;
            if (dot > bestDot) { bestDot = dot; bestE = hop; }
          }
        }
      }
      return bestE >= 0 ? bestE : revE;
    };
    for (let i = 0; i < routes.length; i++) {
      const r = routes[i]!;
      if (!r.open) continue;
      const lastE = lastEdges[i]!, endN = edgeTo[lastE]!, prevN = edgeFrom[lastE]!, ux = edgeUx[lastE]!, uz = edgeUz[lastE]!;
      let pick = pickAt(endN, prevN, ux, uz);
      if (pick < 0) {
        const ex = rawNodes[endN * 2]!, ez = rawNodes[endN * 2 + 1]!;
        let bestD = 5;
        for (let e = 0; e < edgeCount; e++) {
          if (edgeRoute[e]! < 0 || e === lastE) continue;
          const d = Math.hypot(rawNodes[edgeFrom[e]! * 2]! - ex, rawNodes[edgeFrom[e]! * 2 + 1]! - ez);
          if (d < bestD) { bestD = d; pick = e; }
        }
      }
      if (pick >= 0) {
        const tgt = edgeRoute[pick]!, startD = Math.min(routes[tgt]!.length - 0.1, nearestTo(routes[tgt]!, edgeStartDist[pick]!, r.points.at(-2)!, r.points.at(-1)!));
        routes[i] = { ...r, next: { route: tgt, dist: Math.max(0, startD) } };
      }
    }
  }
  return { routes, totalLength, edgeRoute };
}

/** Legacy open-chain route builder used unchanged when replaying recordings without through traffic. */
export function buildLegacyRoadRoutes(
  road: SessionTrafficRoadMeta | undefined, driveSide: RoadDriveSide = "right", scale = 0.7,
): RoadChains {
  return buildChains(road, driveSide, scale, false);
}

/** Directed road routes linked at every intersection so live traffic drives on into the next street. */
export function buildContinuousRoadRoutes(
  road: SessionTrafficRoadMeta | undefined, driveSide: RoadDriveSide = "right", scale = 0.7,
): RoadChains {
  return buildChains(road, driveSide, scale, true);
}
