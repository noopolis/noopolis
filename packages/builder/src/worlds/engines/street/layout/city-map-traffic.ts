// Extracts a compact, strongly connected road network with parking places, depots, taxi ranks,
// real OSM traffic signals, pedestrian crossings, shared tram corridors and bike lanes from a baked CityMap.
// Pure geometry (no DOM, no three.js).
import type { BehaviorSettings } from "@noopolis/model";
import { StreetGraph } from "../../../shared/layout/street-paths-graph.ts";
import type { CityMap } from "./city-map-data.ts";
import { WAY_ONEWAY, WAY_TUNNEL } from "./city-map-format.ts";
import { ROAD_Y } from "./city-map-levels.ts";
import { lineIndex } from "./city-map-plane.ts";
import { Pins, WayIndex } from "./city-map-network.ts";
import { keepJoiningEdges, prunedGraph } from "./city-map-prune.ts";
import { simplifiedWays, strongNetwork } from "./city-map-simplify.ts";
import type { City } from "./city-registry.ts";
import { resolveCityTrafficProfile, type CityTrafficProfile } from "./city-traffic-config.ts";
import {
  extractTrafficPlaces, pointInBuilding, segmentClearOfBuildings, type TrafficPlace, type TrafficPlaceKind,
} from "./city-traffic-places.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

export type { TrafficPlace, TrafficPlaceKind };

export interface TrafficRoadNode {
  readonly index: number;
  readonly at: Point3;
  readonly heading: number;
}

export interface TrafficRoadLink {
  readonly from: number;
  readonly to: number;
  readonly section: string;
  readonly classes: readonly string[];
  readonly lanes: number;
  readonly oneway: boolean;
}

export interface TrafficSignalSpec {
  readonly id: string;
  readonly node: number;
  readonly at: Point3;
  readonly poleAt: Point3;
  readonly heading: number;
  readonly cycleTicks: number;
  readonly openTicks: number;
  readonly offsetTicks: number;
}

export interface TrafficCrossingSpec {
  readonly node: number;
  readonly at: Point3;
}

export interface CityRoadTrafficPlan {
  readonly cityId: string;
  readonly profile: CityTrafficProfile;
  readonly nodes: readonly TrafficRoadNode[];
  readonly links: readonly TrafficRoadLink[];
  readonly parking: readonly TrafficPlace[];
  readonly depots: readonly TrafficPlace[];
  readonly taxiRanks: readonly TrafficPlace[];
  readonly signals: readonly TrafficSignalSpec[];
  readonly crossings: readonly TrafficCrossingSpec[];
  readonly bikeLinks: readonly [Point3, Point3][];
  readonly tramOnlyLinks: readonly [Point3, Point3][];
}

const CAR_ROAD_KINDS = new Set(["main", "street"]);

const ptKey = (p: Point2 | Point3): string => {
  const x = p[0], z = p.length === 3 ? p[2]! : p[1]!;
  return Math.round(x * 100).toString(36) + "." + Math.round(z * 100).toString(36);
};
const round3 = (n: number): number => Math.round(n * 1000) / 1000;
const atRoad = ([x, z]: Point2): Point3 => [round3(x), ROAD_Y, round3(z)];
const sameClasses = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((c, i) => c === b[i]);

// Collapses non-adjacent straight degree-2 pass-through nodes only when the resulting chord clears all buildings.
function simplifyRoadGraph(
  rawNodes: readonly TrafficRoadNode[],
  rawLinks: readonly TrafficRoadLink[],
  pinnedKeys: ReadonlySet<string>,
  map: CityMap,
): { nodes: TrafficRoadNode[]; links: TrafficRoadLink[] } {
  const outAdj: TrafficRoadLink[][] = rawNodes.map(() => []);
  const inAdj: TrafficRoadLink[][] = rawNodes.map(() => []);
  for (const link of rawLinks) {
    outAdj[link.from]!.push(link);
    inAdj[link.to]!.push(link);
  }
  const drop = new Uint8Array(rawNodes.length);
  for (let i = 0; i < rawNodes.length; i++) {
    const n = rawNodes[i]!;
    if (pinnedKeys.has(ptKey(n.at))) continue;
    const outs = outAdj[i]!, ins = inAdj[i]!;
    let a = -1, b = -1;
    if (ins.length === 1 && outs.length === 1 && ins[0]!.from !== outs[0]!.to) {
      if (ins[0]!.oneway !== outs[0]!.oneway || !sameClasses(ins[0]!.classes, outs[0]!.classes)) continue;
      a = ins[0]!.from;
      b = outs[0]!.to;
    } else if (ins.length === 2 && outs.length === 2) {
      const n0 = outs[0]!.to, n1 = outs[1]!.to;
      if (n0 === n1 || !ins.some((e) => e.from === n0) || !ins.some((e) => e.from === n1)) continue;
      if (outs[0]!.oneway !== outs[1]!.oneway || !sameClasses(outs[0]!.classes, outs[1]!.classes)) continue;
      a = n0;
      b = n1;
    } else continue;

    // Keep drops non-adjacent in a single pass so every collapsed chord is exactly pa -> pb.
    if (drop[a] || drop[b]) continue;
    const pa = rawNodes[a]!.at, pb = rawNodes[b]!.at;
    const dx = pb[0] - pa[0], dz = pb[2] - pa[2], len = Math.hypot(dx, dz);
    if (len < 1e-4 || len > 84) continue;
    const perp = Math.abs((n.at[0] - pa[0]) * dz - (n.at[2] - pa[2]) * dx) / len;
    if (perp > 2.0) continue;
    if (!segmentClearOfBuildings(map, pa[0], pa[2], pb[0], pb[2])) continue;
    drop[i] = 1;
  }

  const remap = new Int32Array(rawNodes.length).fill(-1);
  const nodes: TrafficRoadNode[] = [];
  for (let i = 0; i < rawNodes.length; i++) {
    if (drop[i]) continue;
    remap[i] = nodes.length;
    nodes.push({ ...rawNodes[i]!, index: nodes.length });
  }
  const links: TrafficRoadLink[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < rawNodes.length; i++) {
    if (drop[i]) continue;
    for (const first of outAdj[i]!) {
      let prev = i, cur = first.to, guard = 0;
      while (drop[cur] && guard++ < 64) {
        const next = outAdj[cur]!.find((e) => e.to !== prev);
        if (!next) break;
        prev = cur;
        cur = next.to;
      }
      if (drop[cur]) continue;
      const from = remap[i]!, to = remap[cur]!;
      if (from === to) continue;
      const k = `${from}>${to}`;
      if (seen.has(k)) continue;
      seen.add(k);
      links.push({ ...first, from, to });
    }
  }
  return { nodes, links };
}

const planCache = new WeakMap<CityMap, Map<string, CityRoadTrafficPlan | null>>();

/** Builds (and caches) a compact road traffic plan for a real city from its baked CityMap and City config. */
export function buildCityRoadTrafficPlan(
  map: CityMap,
  city: City,
  behavior: BehaviorSettings | undefined,
  societyAnchorPoints: readonly Point2[] = [],
): CityRoadTrafficPlan | null {
  const profile = resolveCityTrafficProfile(city.id, behavior);
  if (!profile) return null;

  const cacheKey = `${profile.carShare}|${profile.speedKmh}|${societyAnchorPoints.length}`;
  let byKey = planCache.get(map);
  if (!byKey) planCache.set(map, (byKey = new Map()));
  if (byKey.has(cacheKey)) return byKey.get(cacheKey) ?? null;

  // Reuse the 0.9 tolerance already cached by city-map-layout (`rideWays`) for a 0 ms cache hit.
  const ways = simplifiedWays(map, 0.9);
  const strong = strongNetwork(ways, (way) => CAR_ROAD_KINDS.has(way.kind) && !(way.flags & WAY_TUNNEL));
  if (!strong.size) { byKey.set(cacheKey, null); return null; }

  const roadIndex = new WayIndex(ways, (_, i) => strong.has(i));
  const mainStrong = new Set([...strong].filter((i) => ways[i]!.kind === "main"));
  const mainIndex = mainStrong.size ? new WayIndex(ways, (_, i) => mainStrong.has(i)) : roadIndex;
  const tramIndex = lineIndex(map.rails.filter((r) => r.kind === "tram").map((r) => r.points));

  const pins = new Pins();
  const { parking, depots, taxiRanks } = extractTrafficPlaces(
    map, city, profile, ways, roadIndex, mainIndex, pins, societyAnchorPoints,
  );

  // Directed road graph over strongly connected drivable ways, split at all pins, then pruned.
  const fullRoad = new StreetGraph(true);
  const edgeMeta = new Map<string, { classes: string[]; lanes: number; oneway: boolean }>();
  for (const w of strong) {
    const way = ways[w]!;
    const pts = pins.points(w, way.points);
    const oneway = Boolean(way.flags & WAY_ONEWAY);
    const lanes = Math.max(1, way.lanes || (oneway ? 1 : way.kind === "main" ? 2 : 1));
    const secId = `${way.kind === "main" ? "rm" : "r"}/${w}`;
    for (let i = 1; i < pts.length; i++) {
      const a = atRoad(pts[i - 1]!), b = atRoad(pts[i]!);
      if (a[0] === b[0] && a[2] === b[2]) continue;
      const mid: Point2 = [(a[0] + b[0]) / 2, (a[2] + b[2]) / 2];
      const classes = tramIndex.near(mid, 1.6) ? ["r", "s", "t"] : ["r"];
      fullRoad.link(a, b, way.kind, secId);
      edgeMeta.set(ptKey(a) + "|" + ptKey(b), { classes, lanes, oneway });
      if (!oneway) {
        fullRoad.link(b, a, way.kind, secId);
        edgeMeta.set(ptKey(b) + "|" + ptKey(a), { classes, lanes, oneway });
      }
    }
  }

  const terminals: Point3[] = [
    ...parking.map((p) => atRoad(p.at)),
    ...depots.map((d) => atRoad(d.at)),
    ...taxiRanks.map((r) => atRoad(r.at)),
  ];
  const clearEdgeCache = new Map<string, boolean>();
  const edgeClears = (a: Point3, b: Point3): boolean => {
    const ka = ptKey(a), kb = ptKey(b), k = ka <= kb ? `${ka}|${kb}` : `${kb}|${ka}`;
    let ok = clearEdgeCache.get(k);
    if (ok === undefined) clearEdgeCache.set(k, (ok = segmentClearOfBuildings(map, a[0], a[2], b[0], b[2])));
    return ok;
  };
  let pruned = prunedGraph(fullRoad, keepJoiningEdges(fullRoad, terminals));
  const blocked = new Set<string>();
  for (let attempt = 0; attempt < 4; attempt++) {
    let foundBad = false;
    for (const edge of pruned.edges) {
      if (!edgeClears(edge.from, edge.to)) {
        const ka = ptKey(edge.from), kb = ptKey(edge.to);
        blocked.add(`${ka}|${kb}`); blocked.add(`${kb}|${ka}`); foundBad = true;
      }
    }
    if (!foundBad) break;
    const filtered = new StreetGraph(true);
    for (const e of fullRoad.edges) if (!blocked.has(`${ptKey(e.from)}|${ptKey(e.to)}`)) filtered.link(e.from, e.to, e.surface, e.section);
    pruned = prunedGraph(filtered, keepJoiningEdges(filtered, terminals));
  }
  if (!pruned.edges.length) { byKey.set(cacheKey, null); return null; }

  const rawIndex = new Map<string, number>();
  const rawNodes: TrafficRoadNode[] = [];
  for (const node of pruned.nodes.values()) {
    const k = ptKey(node.at);
    if (rawIndex.has(k)) continue;
    const firstOut = [...node.out.keys()][0];
    const heading = firstOut ? Math.atan2(firstOut.at[2] - node.at[2], firstOut.at[0] - node.at[0]) : 0;
    rawIndex.set(k, rawNodes.length);
    rawNodes.push({ index: rawNodes.length, at: [round3(node.at[0]), ROAD_Y, round3(node.at[2])], heading: round3(heading) });
  }
  const rawLinks: TrafficRoadLink[] = [];
  const seenLink = new Set<string>();
  for (const edge of pruned.edges) {
    const from = rawIndex.get(ptKey(edge.from)), to = rawIndex.get(ptKey(edge.to));
    if (from === undefined || to === undefined || from === to) continue;
    const lk = `${from}>${to}`;
    if (seenLink.has(lk)) continue;
    seenLink.add(lk);
    const meta = edgeMeta.get(ptKey(edge.from) + "|" + ptKey(edge.to));
    rawLinks.push({
      from, to, section: edge.section ?? `r/${from}-${to}`,
      classes: meta?.classes ?? ["r"], lanes: meta?.lanes ?? 1, oneway: meta?.oneway ?? false,
    });
  }

  const terminalKeys = new Set(terminals.map(ptKey));
  // Five safe non-adjacent simplification passes collapse collinear vertices while preserving building clearance.
  let simplified = { nodes: rawNodes, links: rawLinks };
  for (let pass = 0; pass < 5; pass++) {
    simplified = simplifyRoadGraph(simplified.nodes, simplified.links, terminalKeys, map);
  }
  const { nodes, links } = simplified;

  const onMain = new Uint8Array(nodes.length);
  for (const link of links) {
    if (link.section.startsWith("rm/")) { onMain[link.from] = 1; onMain[link.to] = 1; }
  }

  // Spatial grid over non-terminal road nodes so OSM signal/crossing matching is O(furniture) instead of O(furniture * nodes).
  const CELL = 10;
  const cellKey = (cx: number, cz: number): number => (cx + 4096) * 8192 + (cz + 4096);
  const nodeGrid = new Map<number, TrafficRoadNode[]>();
  for (const node of nodes) {
    if (terminalKeys.has(ptKey(node.at))) continue;
    const k = cellKey(Math.floor(node.at[0] / CELL), Math.floor(node.at[2] / CELL));
    let list = nodeGrid.get(k); if (!list) nodeGrid.set(k, (list = []));
    list.push(node);
  }
  const nearestRoadNode = (fx: number, fz: number, maxDist: number, skip: ReadonlySet<number>): number => {
    const cx = Math.floor(fx / CELL), cz = Math.floor(fz / CELL);
    let bestNode = -1, bestD2 = maxDist * maxDist;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const bucket = nodeGrid.get(cellKey(cx + dx, cz + dz));
        if (!bucket) continue;
        for (const node of bucket) {
          if (skip.has(node.index)) continue;
          const d2 = (fx - node.at[0]) ** 2 + (fz - node.at[2]) ** 2;
          if (d2 < bestD2 || (d2 === bestD2 && (bestNode < 0 || node.index < bestNode))) { bestD2 = d2; bestNode = node.index; }
        }
      }
    }
    return bestNode;
  };

  // Real OSM traffic signals matched to pruned road nodes (deduplicated per junction).
  const signals: TrafficSignalSpec[] = [];
  const signalledNodes = new Set<number>();
  for (const furn of map.furniture) {
    if (furn.kind !== "signals") continue;
    const bestNode = nearestRoadNode(furn.at[0], furn.at[1], 5.5, signalledNodes);
    if (bestNode < 0) continue;
    const chosen = nodes[bestNode]!;
    if (signals.some((s) => (s.at[0] - chosen.at[0]) ** 2 + (s.at[2] - chosen.at[2]) ** 2 < 81)) continue;
    signalledNodes.add(bestNode);
    const cycleTicks = onMain[bestNode] ? profile.signalCycleTicks : Math.max(10, profile.signalCycleTicks - 2);
    const openTicks = Math.max(4, Math.min(cycleTicks - 3, Math.round(cycleTicks * (profile.signalOpenTicks / profile.signalCycleTicks))));
    const wave = Math.abs(Math.round((chosen.at[0] + chosen.at[2]) * 0.25)) % cycleTicks;
    const side = profile.driveSide === "left" ? -1 : 1;
    const roadHit = roadIndex.nearest([chosen.at[0], chosen.at[2]]);
    const halfW = roadHit ? Math.max(2.1, (ways[roadHit.way]?.width ?? 5) * 0.5) : 2.3;
    const ux = Math.cos(chosen.heading), uz = Math.sin(chosen.heading);
    const nx = -uz * side, nz = ux * side;
    let poleAt: Point3 = chosen.at;
    const poleCandidates: [number, number][] = [
      [0, halfW + 0.45], [0, halfW + 0.9], [0, -(halfW + 0.45)], [0, -(halfW + 0.9)],
      [-1.4, halfW + 0.3], [1.4, halfW + 0.3], [-1.4, -(halfW + 0.3)], [1.4, -(halfW + 0.3)],
      [0, 1.85], [0, -1.85], [-1.6, 1.5], [1.6, 1.5], [-1.6, -1.5], [1.6, -1.5],
    ];
    for (const [along, lat] of poleCandidates) {
      const px = round3(chosen.at[0] + ux * along + nx * lat);
      const pz = round3(chosen.at[2] + uz * along + nz * lat);
      if (!pointInBuilding(map, px, pz)) { poleAt = [px, ROAD_Y, pz]; break; }
    }
    signals.push({
      id: `signal-${signals.length}`, node: bestNode, at: chosen.at, poleAt,
      heading: chosen.heading, cycleTicks, openTicks, offsetTicks: wave,
    });
    if (signals.length >= 40) break;
  }

  // Real OSM pedestrian crossings matched to pruned road nodes.
  const crossings: TrafficCrossingSpec[] = [];
  const crossedNodes = new Set<number>();
  for (const furn of map.furniture) {
    if (furn.kind !== "crossing") continue;
    const bestNode = nearestRoadNode(furn.at[0], furn.at[1], 5.0, crossedNodes);
    if (bestNode < 0) continue;
    const chosen = nodes[bestNode]!;
    if (crossings.some((c) => (c.at[0] - chosen.at[0]) ** 2 + (c.at[2] - chosen.at[2]) ** 2 < 64)) continue;
    crossedNodes.add(bestNode);
    crossings.push({ node: bestNode, at: chosen.at });
    if (crossings.length >= 56) break;
  }

  const bikeLinks: [Point3, Point3][] = [];
  for (const way of ways) {
    if (way.kind !== "cycleway" || (way.flags & WAY_TUNNEL) || way.points.length < 2) continue;
    const a = atRoad(way.points[0]!), b = atRoad(way.points.at(-1)!);
    if (Math.hypot(b[0] - a[0], b[2] - a[2]) >= 3) bikeLinks.push([a, b]);
    if (bikeLinks.length >= 16) break;
  }
  const tramOnlyLinks: [Point3, Point3][] = [];
  for (const rail of map.rails) {
    if (rail.kind !== "tram" || rail.points.length < 2) continue;
    const mid: Point2 = [(rail.points[0]![0] + rail.points.at(-1)![0]) / 2, (rail.points[0]![1] + rail.points.at(-1)![1]) / 2];
    const nearRoad = roadIndex.nearest(mid);
    if (nearRoad && nearRoad.distance < 1.6) continue;
    const a = atRoad(rail.points[0]!), b = atRoad(rail.points.at(-1)!);
    if (Math.hypot(b[0] - a[0], b[2] - a[2]) >= 3) tramOnlyLinks.push([a, b]);
    if (tramOnlyLinks.length >= 10) break;
  }

  const plan: CityRoadTrafficPlan = {
    cityId: city.id, profile, nodes, links, parking, depots, taxiRanks, signals, crossings, bikeLinks, tramOnlyLinks,
  };
  byKey.set(cacheKey, plan);
  return plan;
}

/** Returns indices of the largest mutually-reachable (strongly connected) road component. */
export function mainRoadComponent(links: readonly TrafficRoadLink[], nodeCount: number): Set<number> {
  const out = new Map<number, number[]>(), inc = new Map<number, number[]>();
  for (const { from, to } of links) {
    let o = out.get(from); if (!o) out.set(from, (o = [])); o.push(to);
    let i = inc.get(to); if (!i) inc.set(to, (i = [])); i.push(from);
  }
  const reach = (adj: Map<number, number[]>, start: number): Set<number> => {
    const seen = new Set<number>([start]), q = [start];
    for (let k = 0; k < q.length; k++) for (const n of adj.get(q[k]!) ?? []) if (!seen.has(n)) { seen.add(n); q.push(n); }
    return seen;
  };
  let best = new Set<number>();
  const step = Math.max(1, Math.floor(nodeCount / 8));
  for (let i = 0; i < nodeCount; i += step) {
    if (best.has(i)) continue;
    const fwd = reach(out, i), bwd = reach(inc, i);
    const scc = new Set<number>();
    for (const x of fwd) if (bwd.has(x)) scc.add(x);
    if (scc.size > best.size) best = scc;
  }
  return best;
}
