// Directed road-route chaining for street traffic: decomposes strongly-connected smooth edge
// components into closed C1-smoothed loops (outbound avenue + fresh-edge return circuit) so
// vehicles never fade out at interior crossings while keeping edge reuse minimal.
import type { SessionTrafficRoadMeta } from "./city-traffic-codec.ts";
import { buildSmoothedLaneCurve } from "./street-road-curves.ts";
import type { RouteSignalStop } from "./street-signal-queue.ts";

export type RoadDriveSide = "left" | "right";

export interface ViewRoadRoute {
  readonly index: number; readonly points: Float32Array; readonly cumLen: Float32Array;
  readonly headings?: Float32Array | undefined; readonly length: number;
  // Its length as through traffic takes it: a side street counts by its share.
  readonly busy: number; readonly open?: boolean | undefined;
  readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number;
  readonly signals: readonly RouteSignalStop[];
}

interface ParsedRoad {
  readonly rawNodes: number[]; readonly nodeCount: number; readonly edgeCount: number;
  readonly outEdges: number[][]; readonly inDeg: Int32Array; readonly edgeFrom: Int32Array; readonly edgeTo: Int32Array;
  readonly edgeOff: Float32Array; readonly edgeLen: Float32Array; readonly edgeUx: Float32Array; readonly edgeUz: Float32Array;
  readonly kerbRadiusU: number; readonly mergeTaperRatio: number;
}

function parseRoad(road: SessionTrafficRoadMeta | undefined, scale: number): ParsedRoad | null {
  if (!road?.nodes || !road.links) return null;
  const rawNodes = road.nodes.split(",").map(Number), rawLinks = road.links.split(",").map(Number);
  const rawOffsets = road.offsets ? road.offsets.split(",").map(Number) : undefined;
  if (rawNodes.length < 4 || rawLinks.length < 2) return null;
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

/** Legacy open-chain route builder used unchanged when replaying recordings without through traffic. */
export function buildLegacyRoadRoutes(
  road: SessionTrafficRoadMeta | undefined, driveSide: RoadDriveSide = "right", scale = 0.7,
): { routes: ViewRoadRoute[]; totalLength: number } {
  const g = parseRoad(road, scale);
  if (!g) return { routes: [], totalLength: 0 };
  const { rawNodes, edgeCount, outEdges, inDeg, edgeFrom, edgeTo, edgeOff, edgeLen, kerbRadiusU, mergeTaperRatio } = g;
  const used = new Uint8Array(edgeCount), routes: ViewRoadRoute[] = [];
  let totalLength = 0;

  const pushRoute = (nodeSeq: readonly number[], edgeSeq: readonly number[]): void => {
    if (nodeSeq.length < 2) return;
    const coords: [number, number][] = nodeSeq.map((n) => [rawNodes[n * 2]!, rawNodes[n * 2 + 1]!]);
    const curve = buildSmoothedLaneCurve(coords, edgeSeq.map((e) => edgeOff[e]!), driveSide, kerbRadiusU, mergeTaperRatio);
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
    const pLen = curve.points.length, open = pLen >= 4 && Math.hypot(curve.points[0]! - curve.points[pLen - 2]!, curve.points[1]! - curve.points[pLen - 1]!) > .5;
    routes.push({
      index: routes.length, points: curve.points, cumLen: curve.cumLen, headings: curve.headings,
      length: curve.length, busy: curve.length * busy / Math.max(1e-6, way), open,
      minX: curve.minX, maxX: curve.maxX, minZ: curve.minZ, maxZ: curve.maxZ, signals: stops,
    });
    totalLength += curve.length;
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
    pushRoute(seq, edges);
  };

  for (let e = 0; e < edgeCount; e++) if (!used[e] && edgeLen[e]! > 0 && (inDeg[edgeFrom[e]!]! !== 1 || outEdges[edgeFrom[e]!]!.length !== 1)) traceEdge(e);
  for (let e = 0; e < edgeCount; e++) if (!used[e] && edgeLen[e]! > 0) traceEdge(e);
  return { routes, totalLength };
}

function edgeSCC(edgeCount: number, adj: readonly (readonly number[])[]): { comp: Int32Array; sizes: Int32Array } {
  const rev: number[][] = Array.from({ length: edgeCount }, () => []);
  for (let u = 0; u < edgeCount; u++) for (const v of adj[u]!) rev[v]!.push(u);
  const visited = new Uint8Array(edgeCount), order: number[] = [];
  const stU: number[] = [], stI: number[] = [];
  for (let s = 0; s < edgeCount; s++) {
    if (visited[s] || !adj[s]!.length) continue;
    visited[s] = 1; stU.push(s); stI.push(0);
    while (stU.length) {
      const u = stU[stU.length - 1]!, i = stI[stI.length - 1]!, outs = adj[u]!;
      if (i < outs.length) {
        stI[stI.length - 1] = i + 1;
        const v = outs[i]!;
        if (!visited[v]) { visited[v] = 1; stU.push(v); stI.push(0); }
      } else { stU.pop(); stI.pop(); order.push(u); }
    }
  }
  const comp = new Int32Array(edgeCount).fill(-1), sizes = new Int32Array(edgeCount);
  let cid = 0;
  for (let i = order.length - 1; i >= 0; i--) {
    const s = order[i]!;
    if (comp[s]! >= 0) continue;
    comp[s] = cid;
    const q = [s];
    for (let qi = 0; qi < q.length; qi++) {
      for (const p of rev[q[qi]!]!) if (comp[p]! < 0) { comp[p] = cid; q.push(p); }
    }
    sizes[cid] = q.length;
    cid++;
  }
  return { comp, sizes };
}

/**
 * Decomposes the smooth directed edge-SCC into compact closed C1-smoothed circuits by pairing each
 * straight outbound corridor with a fresh-edge-preferring return path back to its start edge.
 * Falls back to open chains when the graph has no directed cycles (such as synthetic test avenues).
 */
export function buildContinuousRoadRoutes(
  road: SessionTrafficRoadMeta | undefined, driveSide: RoadDriveSide = "right", scale = 0.7,
): { routes: ViewRoadRoute[]; totalLength: number } {
  const g = parseRoad(road, scale);
  if (!g) return { routes: [], totalLength: 0 };
  const { rawNodes, edgeCount, outEdges, inDeg, edgeFrom, edgeTo, edgeOff, edgeLen, edgeUx, edgeUz, kerbRadiusU, mergeTaperRatio } = g;
  const sideFlag = road!.sides, sideShare = road!.sideShare ?? 1, signalNodes = road!.signalNodes;
  const edgeBusy = (e: number): number => edgeLen[e]! * (sideFlag?.[e] === "1" ? sideShare : 1);

  const smoothAdj: number[][] = Array.from({ length: edgeCount }, () => []);
  for (let e = 0; e < edgeCount; e++) {
    if (edgeLen[e]! <= 0) continue;
    const u = edgeTo[e]!, prevN = edgeFrom[e]!, ux = edgeUx[e]!, uz = edgeUz[e]!;
    for (const nxt of outEdges[u]!) {
      if (edgeTo[nxt]! === prevN) continue;
      if (ux * edgeUx[nxt]! + uz * edgeUz[nxt]! > -0.25) smoothAdj[e]!.push(nxt);
    }
  }
  const { comp, sizes } = edgeSCC(edgeCount, smoothAdj);
  const cycAdj: number[][] = Array.from({ length: edgeCount }, () => []);
  const cyclable = new Uint8Array(edgeCount);
  let cyclableCount = 0;
  for (let e = 0; e < edgeCount; e++) {
    const c = comp[e]!;
    if (c < 0 || sizes[c]! < 2) continue;
    cyclable[e] = 1; cyclableCount++;
    for (const nxt of smoothAdj[e]!) if (comp[nxt] === c) cycAdj[e]!.push(nxt);
  }
  if (cyclableCount === 0) return buildLegacyRoadRoutes(road, driveSide, scale);

  // Reusable indexed binary min-heap Dijkstra (size <= edgeCount) that strongly prefers fresh
  // unused return streets so outbound + return circuits cover the city with near-1x edge reuse.
  const dist = new Float64Array(edgeCount), seenStamp = new Int32Array(edgeCount), parent = new Int32Array(edgeCount);
  const heapE = new Int32Array(edgeCount + 2), heapPos = new Int32Array(edgeCount);
  const used = new Uint8Array(edgeCount), tried = new Uint8Array(edgeCount), inOut = new Int32Array(edgeCount), edgeUse = new Int32Array(edgeCount);
  const nodeSeen = new Int32Array(g.nodeCount);
  const pairUse = new Map<number, number>();
  const markPair = (a: number, b: number): void => { const k = a * edgeCount + b; pairUse.set(k, (pairUse.get(k) ?? 0) + 1); };
  let stamp = 0, outTag = 0;

  const findReturn = (fromEdge: number, startEdge: number, tagOut: number, allowDupStub: boolean, costCap: number): number[] | null => {
    const tag = ++stamp;
    let size = 0;
    const siftUp = (idx: number): void => {
      const e = heapE[idx]!, d = dist[e]!;
      let i = idx;
      while (i > 0) { const p = (i - 1) >> 1, pe = heapE[p]!; if (dist[pe]! <= d) break; heapE[i] = pe; heapPos[pe] = i; i = p; }
      heapE[i] = e; heapPos[e] = i;
    };
    const pushOrDec = (e: number, d: number): void => {
      dist[e] = d;
      if (seenStamp[e] === tag && heapPos[e]! >= 0) { siftUp(heapPos[e]!); return; }
      seenStamp[e] = tag; heapE[size] = e; heapPos[e] = size; siftUp(size++);
    };
    const pop = (): number => {
      const topE = heapE[0]!; heapPos[topE] = -1;
      const lastE = heapE[--size]!;
      if (size > 0) {
        const lastD = dist[lastE]!;
        let i = 0;
        while (true) {
          const l = i * 2 + 1, r = l + 1;
          let sm = i, smD = lastD;
          if (l < size && dist[heapE[l]!]! < smD) { sm = l; smD = dist[heapE[l]!]!; }
          if (r < size && dist[heapE[r]!]! < smD) sm = r;
          if (sm === i) break;
          const se = heapE[sm]!; heapE[i] = se; heapPos[se] = i; i = sm;
        }
        heapE[i] = lastE; heapPos[lastE] = i;
      }
      return topE;
    };

    parent[fromEdge] = -1; heapPos[fromEdge] = -1; pushOrDec(fromEdge, 0);
    let bestGoal = costCap, foundPrev = -1;
    while (size > 0) {
      const cur = pop(), cd = dist[cur]!;
      if (cd >= bestGoal) break;
      const cux = edgeUx[cur]!, cuz = edgeUz[cur]!, outs = cycAdj[cur]!, curOff = edgeOff[cur]!;
      for (let i = 0; i < outs.length; i++) {
        const nxt = outs[i]!, dot = cux * edgeUx[nxt]! + cuz * edgeUz[nxt]!;
        const offDiff = Math.abs(curOff - edgeOff[nxt]!);
        const turnCost = (1 - dot) * 38 + (dot < 0.35 && Math.min(edgeLen[cur]!, edgeLen[nxt]!) < 4.5 ? 160 : 0) + (offDiff > 0.1 ? offDiff * 380 : offDiff * 120);
        const stub = edgeLen[nxt]! < 2.5;
        const reused = (edgeUse[cur]! > 0 && edgeUse[nxt]! > 0 && (dot < 0.88 || offDiff > 0.04 || stub)) ? (pairUse.get(cur * edgeCount + nxt) ?? 0) : 0;
        if (nxt === startEdge) {
          const gd = cd + turnCost + reused * 420;
          if (gd < bestGoal) { bestGoal = gd; foundPrev = cur; }
          continue;
        }
        if (inOut[nxt] === tagOut) continue;
        const fresh = !used[nxt];
        if (!fresh && stub && !allowDupStub) continue;
        const edgeCost = fresh ? edgeLen[nxt]! * 0.25 : edgeLen[nxt]! * 3.5 + (stub ? edgeUse[nxt]! * 1200 : 0) + reused * 520;
        const nd = cd + edgeCost + turnCost;
        if (nd < bestGoal && (seenStamp[nxt] !== tag || nd < dist[nxt]!)) {
          if (seenStamp[nxt] !== tag) heapPos[nxt] = -1;
          parent[nxt] = cur; pushOrDec(nxt, nd);
        }
      }
    }
    if (foundPrev < 0) return null;
    const ret: number[] = [];
    for (let cur = foundPrev; cur !== fromEdge && cur >= 0; cur = parent[cur]!) ret.push(cur);
    ret.reverse();
    return ret;
  };

  const maxOut = cyclableCount < 500 ? 2 : Math.max(4, Math.min(14, Math.floor(cyclableCount / 140)));
  const started = new Uint8Array(edgeCount), tried2 = new Uint8Array(edgeCount);
  const routes: ViewRoadRoute[] = [];
  let totalLength = 0, sumBusy = 0;

  const buildFrom = (startEdge: number, relaxReuse: boolean, allowDupStub: boolean): void => {
    const tagOut = ++outTag;
    const out: number[] = [startEdge];
    inOut[startEdge] = tagOut;
    nodeSeen[edgeFrom[startEdge]!] = tagOut; nodeSeen[edgeTo[startEdge]!] = tagOut;
    let cur = startEdge, closedDirect = false;
    for (let hop = 1; hop < maxOut; hop++) {
      const cux = edgeUx[cur]!, cuz = edgeUz[cur]!, curOff = edgeOff[cur]!;
      let bestEdge = -1, bestScore = -0.35;
      for (const nxt of cycAdj[cur]!) {
        if ((!allowDupStub && used[nxt]) || inOut[nxt] === tagOut) continue;
        const to = edgeTo[nxt]!;
        if (to === edgeFrom[startEdge] && cycAdj[nxt]!.includes(startEdge) && out.length >= 2) {
          out.push(nxt); inOut[nxt] = tagOut; cur = nxt; closedDirect = true; break;
        }
        if (nodeSeen[to] === tagOut) continue;
        const dot = cux * edgeUx[nxt]! + cuz * edgeUz[nxt]!;
        const offDiff = Math.abs(curOff - edgeOff[nxt]!);
        const stub = edgeLen[nxt]! < 2.5;
        const reused = (edgeUse[cur]! > 0 && edgeUse[nxt]! > 0 && (dot < 0.88 || offDiff > 0.04 || stub)) ? (pairUse.get(cur * edgeCount + nxt) ?? 0) : 0;
        const score = dot - (offDiff > 0.1 ? offDiff * 1.5 : offDiff * 0.45) - (dot < 0.35 && Math.min(edgeLen[cur]!, edgeLen[nxt]!) < 4.5 ? 1.1 : 0) - reused * 1.6 - (stub && used[nxt] ? 2.0 : 0);
        if (score > bestScore) { bestScore = score; bestEdge = nxt; }
      }
      if (closedDirect || bestEdge < 0) break;
      out.push(bestEdge); inOut[bestEdge] = tagOut; nodeSeen[edgeTo[bestEdge]!] = tagOut; cur = bestEdge;
    }
    if (!closedDirect && cycAdj[cur]!.includes(startEdge) && out.length >= 2) closedDirect = true;
    const ret = closedDirect ? [] : findReturn(cur, startEdge, tagOut, allowDupStub, !relaxReuse ? 2200 : (!allowDupStub ? 3600 : Infinity));
    if (!ret) {
      const failMark = !relaxReuse ? tried : (!allowDupStub ? tried2 : null);
      if (failMark) for (const e of out) failMark[e] = 1;
      return;
    }

    const allEdges = ret.length ? [...out, ...ret] : out;
    let freshLen = 0, reuseLen = 0;
    for (const e of allEdges) {
      if (used[e]) reuseLen += edgeLen[e]!;
      else freshLen += edgeLen[e]!;
    }
    if (!relaxReuse && reuseLen > freshLen * 0.45) {
      for (const e of out) tried[e] = 1;
      return;
    }

    let ownedBusy = 0;
    for (let i = 0; i < allEdges.length; i++) {
      const e = allEdges[i]!;
      if (!used[e]) { used[e] = 1; ownedBusy += edgeBusy(e); }
      edgeUse[e]!++;
      tried[e] = 1;
      markPair(e, allEdges[(i + 1) % allEdges.length]!);
    }
    const k = allEdges.length;
    if (k < 2) return;

    let seam = 0, bestSeam = -Infinity;
    for (let i = 0; i < k; i++) {
      const e = allEdges[i]!, nearSig = signalNodes && (signalNodes[edgeFrom[e]!] !== undefined || signalNodes[edgeTo[e]!] !== undefined) ? 1 : 0;
      const score = (nearSig ? 0 : 100) + Math.min(edgeLen[e]!, 40);
      if (score > bestSeam) { bestSeam = score; seam = i; }
    }
    const seamEdge = allEdges[seam]!, sf = edgeFrom[seamEdge]!, st = edgeTo[seamEdge]!;
    const mid: [number, number] = [(rawNodes[sf * 2]! + rawNodes[st * 2]!) * 0.5, (rawNodes[sf * 2 + 1]! + rawNodes[st * 2 + 1]!) * 0.5];
    const coords: [number, number][] = [mid], offsets: number[] = [edgeOff[seamEdge]!], nodeIds: number[] = [-1];
    let polyLen = 0;
    for (let i = 0; i < k; i++) {
      const e = allEdges[(seam + i) % k]!, to = edgeTo[e]!;
      polyLen += edgeLen[e]!; coords.push([rawNodes[to * 2]!, rawNodes[to * 2 + 1]!]); nodeIds.push(to); offsets.push(edgeOff[allEdges[(seam + i + 1) % k]!]!);
    }
    coords.push(mid); nodeIds.push(-1);
    const curve = buildSmoothedLaneCurve(coords, offsets, driveSide, kerbRadiusU, mergeTaperRatio);
    if (!curve || curve.length < 4) return;

    const stops: RouteSignalStop[] = [], seenSig = new Set<string>();
    for (let i = 1; i < nodeIds.length - 1; i++) {
      const sigIdx = signalNodes?.[nodeIds[i]!]; if (sigIdx === undefined) continue;
      const d = curve.nodeDist[i] ?? 0, key = `${sigIdx}:${Math.round(d * 10)}`;
      if (!seenSig.has(key)) { seenSig.add(key); stops.push({ dist: d, signalIdx: sigIdx }); }
    }
    const routeBusy = Math.max(1e-3, ownedBusy) * (curve.length / Math.max(1e-6, polyLen));
    routes.push({
      index: routes.length, points: curve.points, cumLen: curve.cumLen, headings: curve.headings,
      length: curve.length, busy: routeBusy, open: false,
      minX: curve.minX, maxX: curve.maxX, minZ: curve.minZ, maxZ: curve.maxZ, signals: stops,
    });
    started[startEdge] = 1;
    totalLength += curve.length;
    sumBusy += routeBusy;
  };

  for (let e = 0; e < edgeCount; e++) if (cyclable[e] && !used[e] && !tried[e] && (inDeg[edgeFrom[e]!]! !== 1 || outEdges[edgeFrom[e]!]!.length !== 1)) buildFrom(e, false, false);
  for (let e = 0; e < edgeCount; e++) if (cyclable[e] && !used[e] && !tried[e]) buildFrom(e, false, false);
  if (routes.length < 22) {
    for (let e = 0; e < edgeCount && routes.length < 22; e++) if (cyclable[e] && !used[e] && !tried2[e]) buildFrom(e, true, false);
    for (let e = 0; e < edgeCount && routes.length < 22; e++) if (cyclable[e] && !started[e] && !tried2[e]) buildFrom(e, true, false);
  }
  if (routes.length < 22) {
    for (let e = 0; e < edgeCount && routes.length < 22; e++) if (cyclable[e] && !used[e]) buildFrom(e, true, true);
    for (let e = 0; e < edgeCount && routes.length < 22; e++) if (cyclable[e] && !started[e]) buildFrom(e, true, true);
  }
  if (!routes.length) return buildLegacyRoadRoutes(road, driveSide, scale);
  // Preserve the road network's total busy-length weight so city hourly traffic counts stay unchanged.
  let networkBusy = 0;
  for (let e = 0; e < edgeCount; e++) if (edgeLen[e]! > 0) networkBusy += edgeBusy(e);
  if (sumBusy > 0 && networkBusy > sumBusy) {
    const k = networkBusy / sumBusy;
    return { routes: routes.map((r) => ({ ...r, busy: r.busy * k })), totalLength };
  }
  return { routes, totalLength };
}
