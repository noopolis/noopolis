// Surface heavy-rail topology graph and smooth ramp elevation solver for real-city maps.
// Separates elevated viaduct bridges and short inter-bridge gaps from ground stretches and tunnel approaches
// so track height follows the real structure and every tunnel portal sits on the ground. Pure layout geometry.
import type { CityMap } from "./city-map-data.ts";
import { WAY_BRIDGE, WAY_SIDING, WAY_TUNNEL } from "./city-map-format.ts";
import { METRO_VIADUCT_Y, TRACK_Y, VIADUCT_TRACK_Y } from "./city-map-levels.ts";
import type { Point2 } from "./street-path-types.ts";

// Endpoint merge distance when grouping surface rail ways into connected corridors.
const CONNECT_DIST = 3;
// Minimum non-siding length and bridge fraction for a rail system to establish an elevated viaduct network.
const MIN_VIADUCT_LEN = 200;
const MIN_BRIDGE_SHARE = 0.5;
// Maximum distance from an elevated viaduct bridge for a short bridge spur to join it.
const SPUR_REACH = 12;
// Maximum span of a non-bridge gap between elevated bridges that stays flat at viaduct height (~240 m, two blocks).
const MAX_GAP_LEN = 100;
// Short non-tunnel map-edge stub directly attached to an elevated bridge (~29 m) stays at bridge height.
const EDGE_STUB_MAX = 12;
// Horizontal ramp length (~100 m) between viaduct height (+7.2 m) and ground track height.
export const RAMP_LEN = 42;
// Clearance distance (~14.4 m) over which any ramp smoothly reaches ground before a tunnel junction.
const TUNNEL_CLEAR = 6;

export interface RampRail {
  readonly railIndex: number;
  readonly viaductY: number;
  readonly length: number;
  readonly cumLen: readonly number[];
  readonly dElevU: number;
  readonly dElevV: number;
  readonly dTunU: number;
  readonly dTunV: number;
}

export interface RailGraphElevation {
  readonly hasElevated: boolean;
  readonly railIndices: readonly number[];
  readonly flatElevated: ReadonlyMap<number, number>;
  readonly rampRails: ReadonlyMap<number, RampRail>;
  readonly elevatedRails: ReadonlySet<number>;
}

interface GraphEdge {
  readonly localIdx: number;
  readonly railIndex: number;
  readonly u: number;
  readonly v: number;
  readonly len: number;
  readonly cumLen: readonly number[];
  readonly isBridge: boolean;
  readonly isSiding: boolean;
}

interface GraphNode {
  readonly x: number;
  readonly z: number;
  readonly isTunnel: boolean;
  readonly edges: GraphEdge[];
}

const cellKey = (cx: number, cz: number): number => (cx + 32768) * 65536 + (cz + 32768);
const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

function addCell<T>(grid: Map<number, T[]>, key: number, value: T): void {
  const list = grid.get(key);
  if (list) list.push(value);
  else grid.set(key, [value]);
}

function hasNearPoint(grid: Map<number, Point2[]>, p: Point2, reach: number): boolean {
  const cx = Math.floor(p[0] / reach), cz = Math.floor(p[1] / reach);
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      for (const q of grid.get(cellKey(cx + dx, cz + dz)) ?? []) {
        if (Math.hypot(p[0] - q[0], p[1] - q[1]) <= reach) return true;
      }
    }
  }
  return false;
}

function makeUnionFind(size: number): { find(x: number): number; unite(a: number, b: number): void } {
  const parent = new Int32Array(size);
  for (let i = 0; i < size; i++) parent[i] = i;
  const find = (x: number): number => {
    while (parent[x] !== x) { parent[x] = parent[parent[x]!]!; x = parent[x]!; }
    return x;
  };
  const unite = (a: number, b: number): void => {
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };
  return { find, unite };
}

/** Computes the smooth track height at arc-length `arc` along a ramping non-bridge rail way. */
export function rampTrackY(ramp: RampRail, arc: number): number {
  const s = Math.max(0, Math.min(ramp.length, arc));
  const de = Math.min(ramp.dElevU + s, ramp.dElevV + (ramp.length - s));
  const dt = Math.min(ramp.dTunU + s, ramp.dTunV + (ramp.length - s));
  const span = dt < Infinity && de + dt < RAMP_LEN ? de + dt : RAMP_LEN;
  if (de >= span || dt <= 0 || span <= 0) return TRACK_Y;
  const elevT = 1 - smoothstep(0, span, de);
  const tunT = span === RAMP_LEN && dt < TUNNEL_CLEAR ? smoothstep(0, TUNNEL_CLEAR, dt) : 1;
  return TRACK_Y + (ramp.viaductY - TRACK_Y) * elevT * tunT;
}

/** Projects `(x, z)` onto a polyline and returns its arc-length along `cumLen`. */
export function projectRailArc(points: readonly Point2[], cumLen: readonly number[], x: number, z: number): number {
  let bestD2 = Infinity, bestArc = 0;
  for (let k = 0; k + 1 < points.length; k++) {
    const a = points[k]!, b = points[k + 1]!;
    const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2)) : 0;
    const px = a[0] + dx * t - x, pz = a[1] + dz * t - z;
    const d2 = px * px + pz * pz;
    if (d2 < bestD2) { bestD2 = d2; bestArc = cumLen[k]! + Math.sqrt(l2) * t; }
  }
  return bestArc;
}

function boundedDijkstra(
  nodes: readonly GraphNode[],
  seed: (nodeIdx: number) => boolean,
  canTraverse: (edge: GraphEdge) => boolean,
  blockNode: (nodeIdx: number) => boolean,
  maxDist: number,
): Float64Array {
  const dist = new Float64Array(nodes.length).fill(Infinity);
  const visited = new Uint8Array(nodes.length);
  for (let i = 0; i < nodes.length; i++) if (seed(i)) dist[i] = 0;
  for (;;) {
    let u = -1, best = Infinity;
    for (let i = 0; i < nodes.length; i++) {
      if (!visited[i] && dist[i]! < best) { best = dist[i]!; u = i; }
    }
    if (u < 0 || best >= maxDist) break;
    visited[u] = 1;
    if (blockNode(u)) continue;
    for (const edge of nodes[u]!.edges) {
      if (!canTraverse(edge)) continue;
      const to = edge.u === u ? edge.v : edge.u;
      if (blockNode(to)) continue;
      const nd = dist[u]! + edge.len;
      if (nd < dist[to]!) dist[to] = nd;
    }
  }
  return dist;
}

function solveRailKind(
  map: CityMap,
  kind: "rail" | "metro",
  viaductY: number,
  landmarkElev: ((x: number, z: number, baseY?: number) => number | undefined) | null | undefined,
  landmarkDeck: ((x: number, z: number) => boolean) | null | undefined,
  outRailIndices: number[],
  flatElevated: Map<number, number>,
  rampRails: Map<number, RampRail>,
  elevatedRails: Set<number>,
): void {
  const railIndices: number[] = [];
  const tunGrid = new Map<number, Point2[]>();
  const addPoint = (grid: Map<number, Point2[]>, p: Point2, reach: number): void => {
    addCell(grid, cellKey(Math.floor(p[0] / reach), Math.floor(p[1] / reach)), p);
  };
  for (let i = 0; i < map.rails.length; i++) {
    const r = map.rails[i]!;
    if (r.kind !== kind || r.points.length < 2) continue;
    if (r.flags & WAY_TUNNEL) {
      addPoint(tunGrid, r.points[0]!, CONNECT_DIST);
      addPoint(tunGrid, r.points[r.points.length - 1]!, CONNECT_DIST);
    } else {
      railIndices.push(i);
      outRailIndices.push(i);
    }
  }
  const count = railIndices.length;
  if (!count) return;

  // Merge surface rail endpoints within CONNECT_DIST into graph nodes.
  const nodes: GraphNode[] = [];
  const nodeGrid = new Map<number, number[]>();
  const findOrCreateNode = (p: Point2): number => {
    const cx = Math.floor(p[0] / CONNECT_DIST), cz = Math.floor(p[1] / CONNECT_DIST);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        for (const id of nodeGrid.get(cellKey(cx + dx, cz + dz)) ?? []) {
          const n = nodes[id]!;
          if (Math.hypot(p[0] - n.x, p[1] - n.z) <= CONNECT_DIST) return id;
        }
      }
    }
    const id = nodes.length;
    nodes.push({ x: p[0], z: p[1], isTunnel: hasNearPoint(tunGrid, p, CONNECT_DIST), edges: [] });
    addCell(nodeGrid, cellKey(cx, cz), id);
    return id;
  };

  const edges: GraphEdge[] = [];
  for (let localIdx = 0; localIdx < count; localIdx++) {
    const railIndex = railIndices[localIdx]!;
    const r = map.rails[railIndex]!, pts = r.points;
    const cumLen: number[] = [0];
    let len = 0;
    for (let k = 1; k < pts.length; k++) {
      len += Math.hypot(pts[k]![0] - pts[k - 1]![0], pts[k]![1] - pts[k - 1]![1]);
      cumLen.push(len);
    }
    const u = findOrCreateNode(pts[0]!), v = findOrCreateNode(pts[pts.length - 1]!);
    const edge: GraphEdge = {
      localIdx, railIndex, u, v, len, cumLen,
      isBridge: !!(r.flags & WAY_BRIDGE),
      isSiding: !!(r.flags & WAY_SIDING),
    };
    edges.push(edge);
    nodes[u]!.edges.push(edge);
    if (v !== u) nodes[v]!.edges.push(edge);
  }

  // Step 1: Check whether this city has an elevated viaduct network (keeps canal-bridge cities at ground).
  const wholeUF = makeUnionFind(count);
  for (const node of nodes) {
    for (let k = 1; k < node.edges.length; k++) wholeUF.unite(node.edges[0]!.localIdx, node.edges[k]!.localIdx);
  }
  const stats = new Map<number, { nsLen: number; nsBrLen: number; hasLandmark: boolean }>();
  for (const edge of edges) {
    const root = wholeUF.find(edge.localIdx);
    let st = stats.get(root);
    if (!st) stats.set(root, (st = { nsLen: 0, nsBrLen: 0, hasLandmark: false }));
    if (!edge.isSiding) {
      st.nsLen += edge.len;
      if (edge.isBridge) st.nsBrLen += edge.len;
    }
    if ((landmarkElev || landmarkDeck) && !st.hasLandmark) {
      for (const p of map.rails[edge.railIndex]!.points) {
        if ((landmarkElev && (landmarkElev(p[0], p[1], TRACK_Y) ?? TRACK_Y) > TRACK_Y + 0.5) || landmarkDeck?.(p[0], p[1])) {
          st.hasLandmark = true;
          break;
        }
      }
    }
  }
  const viaductRoots = new Set<number>();
  for (const [root, st] of stats) {
    if (st.hasLandmark || (st.nsLen >= MIN_VIADUCT_LEN && st.nsBrLen / st.nsLen >= MIN_BRIDGE_SHARE)) viaductRoots.add(root);
  }
  if (!viaductRoots.size) return;

  // Step 2: Mark elevated WAY_BRIDGE ways (viaduct components, major standalone bridges and adjacent bridge spurs).
  const flatLocal = new Set<number>();
  const bridgeUF = makeUnionFind(count);
  for (const node of nodes) {
    const brs = node.edges.filter((e) => e.isBridge);
    for (let k = 1; k < brs.length; k++) bridgeUF.unite(brs[0]!.localIdx, brs[k]!.localIdx);
  }
  const bridgeCompLen = new Map<number, number>();
  for (const edge of edges) {
    if (edge.isBridge && !edge.isSiding) {
      const root = bridgeUF.find(edge.localIdx);
      bridgeCompLen.set(root, (bridgeCompLen.get(root) ?? 0) + edge.len);
    }
  }
  for (const edge of edges) {
    if (edge.isBridge) {
      if (viaductRoots.has(wholeUF.find(edge.localIdx)) || (bridgeCompLen.get(bridgeUF.find(edge.localIdx)) ?? 0) >= MIN_VIADUCT_LEN) {
        flatLocal.add(edge.localIdx);
      }
    } else if (landmarkDeck && !nodes[edge.u]!.isTunnel && !nodes[edge.v]!.isTunnel) {
      if (map.rails[edge.railIndex]!.points.some(([x, z]) => landmarkDeck(x, z))) {
        flatLocal.add(edge.localIdx);
      }
    }
  }
  const bridgePtGrid = new Map<number, Point2[]>();
  const indexBridgePts = (ri: number): void => {
    for (const p of map.rails[ri]!.points) addPoint(bridgePtGrid, p, SPUR_REACH);
  };
  for (const li of flatLocal) indexBridgePts(edges[li]!.railIndex);
  for (const edge of edges) {
    if (flatLocal.has(edge.localIdx) || !edge.isBridge) continue;
    const pts = map.rails[edge.railIndex]!.points;
    if (hasNearPoint(bridgePtGrid, pts[Math.floor(pts.length / 2)]!, SPUR_REACH)) {
      flatLocal.add(edge.localIdx);
      indexBridgePts(edge.railIndex);
    }
  }

  // Step 3: Lift only short non-bridge gaps between elevated bridges (and tiny map-edge stubs), never near tunnels.
  const isBridgeNode = new Uint8Array(nodes.length);
  for (const li of flatLocal) {
    const edge = edges[li]!;
    if (!nodes[edge.u]!.isTunnel) isBridgeNode[edge.u] = 1;
    if (!nodes[edge.v]!.isTunnel) isBridgeNode[edge.v] = 1;
  }
  const nbUF = makeUnionFind(count);
  for (let ni = 0; ni < nodes.length; ni++) {
    if (isBridgeNode[ni] || nodes[ni]!.isTunnel) continue;
    const nbs = nodes[ni]!.edges.filter((e) => !flatLocal.has(e.localIdx));
    for (let k = 1; k < nbs.length; k++) nbUF.unite(nbs[0]!.localIdx, nbs[k]!.localIdx);
  }
  const nbComps = new Map<number, GraphEdge[]>();
  for (const edge of edges) {
    if (flatLocal.has(edge.localIdx)) continue;
    addCell(nbComps, nbUF.find(edge.localIdx), edge);
  }
  for (const list of nbComps.values()) {
    const touched = new Set<number>();
    for (const edge of list) { touched.add(edge.u); touched.add(edge.v); }
    let hasTunnel = false;
    const brNodeIds: number[] = [];
    for (const id of touched) {
      if (nodes[id]!.isTunnel) { hasTunnel = true; break; }
      if (isBridgeNode[id]) brNodeIds.push(id);
    }
    if (hasTunnel || !brNodeIds.length) continue;

    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, maxWayLen = 0;
    for (const edge of list) {
      if (edge.len > maxWayLen) maxWayLen = edge.len;
      for (const p of map.rails[edge.railIndex]!.points) {
        if (p[0] < minX) minX = p[0];
        if (p[0] > maxX) maxX = p[0];
        if (p[1] < minZ) minZ = p[1];
        if (p[1] > maxZ) maxZ = p[1];
      }
    }
    const span = Math.hypot(maxX - minX, maxZ - minZ);
    let brSpread = 0;
    for (let a = 0; a < brNodeIds.length; a++) {
      const na = nodes[brNodeIds[a]!]!;
      for (let b = a + 1; b < brNodeIds.length; b++) {
        const nb = nodes[brNodeIds[b]!]!;
        brSpread = Math.max(brSpread, Math.hypot(na.x - nb.x, na.z - nb.z));
      }
    }
    const isShortGap = brNodeIds.length >= 2 && brSpread >= span * 0.5 && span <= MAX_GAP_LEN && maxWayLen <= MAX_GAP_LEN;
    const isEdgeStub = span <= EDGE_STUB_MAX && maxWayLen <= EDGE_STUB_MAX;
    if (isShortGap || isEdgeStub) {
      for (const edge of list) flatLocal.add(edge.localIdx);
    }
  }

  // Step 4: Compute smooth ramps along remaining non-bridge rails leaving elevated viaducts.
  const isFlatNode = new Uint8Array(nodes.length);
  for (const li of flatLocal) {
    const edge = edges[li]!;
    if (!nodes[edge.u]!.isTunnel) isFlatNode[edge.u] = 1;
    if (!nodes[edge.v]!.isTunnel) isFlatNode[edge.v] = 1;
  }
  const dElev = boundedDijkstra(nodes, (i) => !!isFlatNode[i], (e) => !flatLocal.has(e.localIdx), (i) => nodes[i]!.isTunnel, RAMP_LEN);
  const dTun = boundedDijkstra(nodes, (i) => nodes[i]!.isTunnel, (e) => !flatLocal.has(e.localIdx), () => false, TUNNEL_CLEAR + RAMP_LEN);

  for (const edge of edges) {
    if (flatLocal.has(edge.localIdx)) {
      flatElevated.set(edge.railIndex, viaductY);
      elevatedRails.add(edge.railIndex);
    } else if (dElev[edge.u]! < RAMP_LEN || dElev[edge.v]! < RAMP_LEN) {
      rampRails.set(edge.railIndex, {
        railIndex: edge.railIndex, viaductY, length: edge.len, cumLen: edge.cumLen,
        dElevU: dElev[edge.u]!, dElevV: dElev[edge.v]!, dTunU: dTun[edge.u]!, dTunV: dTun[edge.v]!,
      });
      elevatedRails.add(edge.railIndex);
    }
  }
}

/** Classifies surface heavy-rail and metro ways into flat elevated viaducts, approach ramps and ground tracks. */
export function buildRailGraph(
  map: CityMap,
  landmarkElev: ((x: number, z: number, baseY?: number) => number | undefined) | null | undefined,
  landmarkDeck?: ((x: number, z: number) => boolean) | null,
): RailGraphElevation {
  const railIndices: number[] = [];
  const flatElevated = new Map<number, number>();
  const rampRails = new Map<number, RampRail>();
  const elevatedRails = new Set<number>();
  solveRailKind(map, "rail", VIADUCT_TRACK_Y, landmarkElev, landmarkDeck, railIndices, flatElevated, rampRails, elevatedRails);
  solveRailKind(map, "metro", METRO_VIADUCT_Y, null, null, railIndices, flatElevated, rampRails, elevatedRails);
  return { hasElevated: elevatedRails.size > 0, railIndices, flatElevated, rampRails, elevatedRails };
}
