// Extracts a compact, strongly connected road network with parking places, depots, taxi ranks,
// real OSM traffic signals, pedestrian crossings, shared tram corridors and bike lanes from a baked CityMap.
// Pure geometry (no DOM, no three.js).
import type { BehaviorSettings } from "@noopolis/model";
import { cityMapFiles } from "#city-maps";
import { StreetGraph } from "../../../shared/layout/index.ts";
import type { CityMap } from "./city-map-data.ts";
import { croppedMapInfo } from "./city-map-crop.ts";
import { WAY_BRIDGE, WAY_CYCLE_LANE, WAY_ONEWAY, WAY_TUNNEL } from "./city-map-format.ts";
import { ROAD_Y } from "./city-map-levels.ts";
import { CYCLE_LANE_WIDTH, wayHalfWidth } from "./city-map-way-width.ts";
import { lineIndex } from "./city-map-plane.ts";
import { Pins, WayIndex } from "./city-map-network.ts";
import { keepJoiningEdges, prunedGraph } from "./city-map-prune.ts";
import { simplifiedWays, strongNetwork } from "./city-map-simplify.ts";
import type { City } from "./city-registry.ts";
import { resolveCityTrafficProfile, type DriveSide } from "./city-traffic-config.ts";
import { chordNearCenterline, mainRoadComponent, polePointClear, sweptLaneClearDirs } from "./city-traffic-clearance.ts";
import { EMPTY_STOP_OBSTACLES, type CityStopObstacles } from "./city-stop-obstacles.ts";
import {
  unpackBakedTraffic, type CityRoadTrafficPlan, type TrafficCrossingSpec,
  type TrafficRoadLink, type TrafficRoadNode, type TrafficSignalSpec,
} from "./city-traffic-codec.ts";
import { extractTrafficPlaces, type TrafficPlace, type TrafficPlaceKind } from "./city-traffic-places.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

export {
  mainRoadComponent,
  type CityRoadTrafficPlan, type TrafficCrossingSpec, type TrafficPlace, type TrafficPlaceKind,
  type TrafficRoadLink, type TrafficRoadNode, type TrafficSignalSpec,
};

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
  rawNodes: readonly TrafficRoadNode[], rawLinks: readonly TrafficRoadLink[], pinnedKeys: ReadonlySet<string>,
  map: CityMap, stops: CityStopObstacles, driveSide: DriveSide, scale: number, failedChords: Set<string>,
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
    let a = -1, b = -1, twoWay = false;
    if (ins.length === 1 && outs.length === 1 && ins[0]!.from !== outs[0]!.to) {
      if (ins[0]!.oneway !== outs[0]!.oneway || ins[0]!.lanes !== outs[0]!.lanes
        || Math.abs((ins[0]!.half ?? 1.05) - (outs[0]!.half ?? 1.05)) > 0.12
        || !sameClasses(ins[0]!.classes, outs[0]!.classes)) continue;
      a = ins[0]!.from;
      b = outs[0]!.to;
    } else if (ins.length === 2 && outs.length === 2) {
      const n0 = outs[0]!.to, n1 = outs[1]!.to;
      if (n0 === n1 || !ins.some((e) => e.from === n0) || !ins.some((e) => e.from === n1)) continue;
      if (outs[0]!.oneway !== outs[1]!.oneway || outs[0]!.lanes !== outs[1]!.lanes
        || Math.abs((outs[0]!.half ?? 1.05) - (outs[1]!.half ?? 1.05)) > 0.12
        || !sameClasses(outs[0]!.classes, outs[1]!.classes)) continue;
      a = n0;
      b = n1;
      twoWay = true;
    } else continue;

    // Keep drops non-adjacent in a single pass so every collapsed chord is exactly pa -> pb.
    if (drop[a] || drop[b]) continue;
    const pa = rawNodes[a]!.at, pb = rawNodes[b]!.at;
    const dx = pb[0] - pa[0], dz = pb[2] - pa[2], len = Math.hypot(dx, dz);
    if (len < 1e-4 || len > 115) continue;
    const perp = Math.abs((n.at[0] - pa[0]) * dz - (n.at[2] - pa[2]) * dx) / len;
    const half = outs[0]!.half ?? 1.05;
    const maxDrift = Math.min(0.42, Math.max(0.20, half * 0.26));
    if (perp > maxDrift) continue;
    const ck = `${ptKey(pa)}|${ptKey(pb)}|${twoWay ? 1 : 0}`;
    if (failedChords.has(ck)) continue;
    if (!chordNearCenterline(map, pa[0], pa[2], pb[0], pb[2], maxDrift + 0.04)) { failedChords.add(ck); continue; }
    const [fwdOk, revOk] = sweptLaneClearDirs(map, stops, pa[0], pa[2], pb[0], pb[2], twoWay, driveSide, scale, 0.5);
    if (!fwdOk || (twoWay && !revOk)) { failedChords.add(ck); continue; }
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

/** Builds (and caches) a compact road traffic plan, preferring the city's baked `traffic.json` when valid. */
export function buildCityRoadTrafficPlan(
  map: CityMap, city: City, behavior: BehaviorSettings | undefined,
  societyAnchorPoints: readonly Point2[] = [], stops: CityStopObstacles = EMPTY_STOP_OBSTACLES, scale = 0.72,
): CityRoadTrafficPlan | null {
  const profile = resolveCityTrafficProfile(city.id, behavior, croppedMapInfo(map)?.areaRatio);
  if (!profile) return null;
  const cacheKey = `${profile.carShare}|${profile.speedKmh}|${societyAnchorPoints.length}|${stops.boxes.length}|${stops.waits.length}|${Math.round(scale * 100)}`;
  let byKey = planCache.get(map);
  if (!byKey) planCache.set(map, (byKey = new Map()));
  if (byKey.has(cacheKey)) return byKey.get(cacheKey) ?? null;
  const fromBake = unpackBakedTraffic(cityMapFiles(city.id)?.traffic, map, city.id, profile, stops, scale);
  const plan = fromBake ?? computeCityRoadTrafficPlan(map, city, behavior, societyAnchorPoints, stops, scale);
  byKey.set(cacheKey, plan);
  return plan;
}

/** Computes a fresh road traffic plan from `map` and `stops` (used by `city-traffic-bake.ts` and unbaked fallback). */
export function computeCityRoadTrafficPlan(
  map: CityMap, city: City, behavior: BehaviorSettings | undefined,
  societyAnchorPoints: readonly Point2[] = [], stops: CityStopObstacles = EMPTY_STOP_OBSTACLES, scale = 0.72,
): CityRoadTrafficPlan | null {
  const profile = resolveCityTrafficProfile(city.id, behavior, croppedMapInfo(map)?.areaRatio);
  if (!profile) return null;

  // Filter drivable ways to swept-lane-clear directed edges and take the largest strongly connected component.
  const ways = simplifiedWays(map, 0.22);
  const strong = strongNetwork(ways, (way) => CAR_ROAD_KINDS.has(way.kind) && !(way.flags & WAY_TUNNEL));
  if (!strong.size) return null;

  const nodeIdByKey = new Map<string, number>();
  const keyOfNode = (p: Point2): number => {
    const k = ptKey(p);
    let id = nodeIdByKey.get(k);
    if (id === undefined) nodeIdByKey.set(k, (id = nodeIdByKey.size));
    return id;
  };
  interface ClearSeg { way: number; seg: number; fwd: boolean; rev: boolean; u: number; v: number }
  const clearSegs: ClearSeg[] = [], clearLinks: { from: number; to: number }[] = [];
  const tramIndex = lineIndex(map.rails.filter((r) => r.kind === "tram").map((r) => r.points));
  for (const w of strong) {
    const way = ways[w]!, oneway = Boolean(way.flags & WAY_ONEWAY), bridge = Boolean(way.flags & WAY_BRIDGE);
    for (let i = 0; i + 1 < way.points.length; i++) {
      const a = way.points[i]!, b = way.points[i + 1]!, u = keyOfNode(a), v = keyOfNode(b);
      if (u === v) continue;
      const [fwd, rev] = sweptLaneClearDirs(map, stops, a[0], a[1], b[0], b[1], !oneway, profile.driveSide, scale, 1.0, bridge);
      if (!fwd && !rev) continue;
      clearSegs.push({ way: w, seg: i, fwd, rev, u, v });
      if (fwd) clearLinks.push({ from: u, to: v });
      if (rev) clearLinks.push({ from: v, to: u });
    }
  }
  const clearScc = mainRoadComponent(clearLinks, nodeIdByKey.size);
  if (!clearScc.size) return null;

  const clearWaySet = new Set<number>(), clearSegSet = new Set<string>(), clearDirSet = new Set<string>();
  for (const seg of clearSegs) {
    if (!clearScc.has(seg.u) || !clearScc.has(seg.v)) continue;
    clearWaySet.add(seg.way);
    clearSegSet.add(`${seg.way}:${seg.seg}`);
    if (seg.fwd) clearDirSet.add(`${seg.way}:${seg.seg}:+`);
    if (seg.rev) clearDirSet.add(`${seg.way}:${seg.seg}:-`);
  }
  const roadIndex = new WayIndex(ways, (_, i) => clearWaySet.has(i));
  const mainClear = new Set([...clearWaySet].filter((i) => ways[i]!.kind === "main"));
  const mainIndex = mainClear.size ? new WayIndex(ways, (_, i) => mainClear.has(i)) : roadIndex;

  const pins = new Pins();
  const { parking, depots, taxiRanks } = extractTrafficPlaces(
    map, city, profile, ways, roadIndex, mainIndex, pins, societyAnchorPoints, stops, scale,
    (w, seg) => clearSegSet.has(`${w}:${seg}`),
  );

  const fullRoad = new StreetGraph(true);
  const edgeMeta = new Map<string, { classes: string[]; lanes: number; oneway: boolean; bridge: boolean; half: number }>();
  for (const w of clearWaySet) {
    const way = ways[w]!, oneway = Boolean(way.flags & WAY_ONEWAY), bridge = Boolean(way.flags & WAY_BRIDGE);
    const lanes = Math.max(1, way.lanes || (oneway ? 1 : way.kind === "main" ? 2 : 1));
    const rawHalf = wayHalfWidth(way);
    const cycle = (way.flags & WAY_CYCLE_LANE) && rawHalf * 2 > 2 * CYCLE_LANE_WIDTH + 0.8 ? CYCLE_LANE_WIDTH : 0;
    const half = Math.round(Math.max(0.45, rawHalf - cycle) * 100) / 100;
    const secId = `${way.kind === "main" ? "rm" : "r"}/${w}`;
    const pts = pins.points(w, way.points);
    let origIdx = 0;
    for (let i = 1; i < pts.length; i++) {
      const p0 = pts[i - 1]!, p1 = pts[i]!;
      while (origIdx + 1 < way.points.length - 1 && ptKey(p0) === ptKey(way.points[origIdx + 1]!)) origIdx++;
      const fwd = clearDirSet.has(`${w}:${origIdx}:+`), rev = clearDirSet.has(`${w}:${origIdx}:-`);
      if (!fwd && !rev) continue;
      const a = atRoad(p0), b = atRoad(p1);
      if (a[0] === b[0] && a[2] === b[2]) continue;
      const mid: Point2 = [(a[0] + b[0]) / 2, (a[2] + b[2]) / 2];
      const classes = tramIndex.near(mid, 1.6) ? ["r", "s", "t"] : ["r"];
      if (fwd) { fullRoad.link(a, b, way.kind, secId); edgeMeta.set(ptKey(a) + "|" + ptKey(b), { classes, lanes, oneway, bridge, half }); }
      if (rev) { fullRoad.link(b, a, way.kind, secId); edgeMeta.set(ptKey(b) + "|" + ptKey(a), { classes, lanes, oneway, bridge, half }); }
    }
  }

  const terminals: Point3[] = [...parking.map((p) => atRoad(p.at)), ...depots.map((d) => atRoad(d.at)), ...taxiRanks.map((r) => atRoad(r.at))];
  const preferArterial = city.definition.traffic?.preferArterial ?? fullRoad.nodes.size > 1500;
  const edgeWeight = preferArterial
    ? (edge: { readonly surface: string; readonly length: number }): number => (edge.surface === "main" ? edge.length : edge.length * 1.35)
    : undefined;
  const sigFurn = map.furniture.filter((f) => f.kind === "signals");
  let pruned = prunedGraph(fullRoad, keepJoiningEdges(fullRoad, terminals, edgeWeight));
  if (!preferArterial && pruned.nodes.size < 340 && fullRoad.nodes.size > pruned.nodes.size) {
    const allFull = [...fullRoad.nodes.values()].map((n) => n.at), extra: Point3[] = [];
    for (const f of sigFurn) {
      let best: Point3 | undefined, bestD2 = 30.25;
      for (const p of allFull) {
        const d2 = (f.at[0] - p[0]) ** 2 + (f.at[1] - p[2]) ** 2;
        if (d2 < bestD2) { bestD2 = d2; best = p; }
      }
      if (best && extra.every((e) => (e[0] - best![0]) ** 2 + (e[2] - best![2]) ** 2 >= 81)) extra.push(best);
      if (extra.length >= 16) break;
    }
    pruned = prunedGraph(fullRoad, keepJoiningEdges(fullRoad, [...terminals, ...extra], edgeWeight));
  }
  if (!pruned.edges.length) return null;

  const rawIndex = new Map<string, number>(), rawNodes: TrafficRoadNode[] = [];
  for (const node of pruned.nodes.values()) {
    const k = ptKey(node.at);
    if (rawIndex.has(k)) continue;
    const firstOut = [...node.out.keys()][0];
    const heading = firstOut ? Math.atan2(firstOut.at[2] - node.at[2], firstOut.at[0] - node.at[0]) : 0;
    rawIndex.set(k, rawNodes.length);
    rawNodes.push({ index: rawNodes.length, at: [round3(node.at[0]), ROAD_Y, round3(node.at[2])], heading: round3(heading) });
  }
  const rawLinks: TrafficRoadLink[] = [], checkedPairs = new Set<string>();
  const edgeByDir = new Map<string, { from: number; to: number; edge: (typeof pruned.edges)[number] }>();
  for (const edge of pruned.edges) {
    const from = rawIndex.get(ptKey(edge.from)), to = rawIndex.get(ptKey(edge.to));
    if (from === undefined || to === undefined || from === to) continue;
    const lk = `${from}>${to}`;
    if (!edgeByDir.has(lk)) edgeByDir.set(lk, { from, to, edge });
  }
  const pushClear = (item: { from: number; to: number; edge: (typeof pruned.edges)[number] }): void => {
    const meta = edgeMeta.get(ptKey(item.edge.from) + "|" + ptKey(item.edge.to));
    rawLinks.push({
      from: item.from, to: item.to, section: item.edge.section ?? `r/${item.from}-${item.to}`,
      classes: meta?.classes ?? ["r"], lanes: meta?.lanes ?? 1, oneway: meta?.oneway ?? false,
      ...(meta?.half !== undefined ? { half: meta.half } : {}),
    });
  };
  for (const item of edgeByDir.values()) {
    const pairKey = item.from < item.to ? `${item.from}:${item.to}` : `${item.to}:${item.from}`;
    if (checkedPairs.has(pairKey)) continue;
    checkedPairs.add(pairKey);
    const rev = edgeByDir.get(`${item.to}>${item.from}`), meta = edgeMeta.get(ptKey(item.edge.from) + "|" + ptKey(item.edge.to));
    const [fwdOk, revOk] = sweptLaneClearDirs(map, stops, item.edge.from[0], item.edge.from[2], item.edge.to[0], item.edge.to[2], rev !== undefined, profile.driveSide, scale, 0.5, meta?.bridge ?? false);
    if (fwdOk) pushClear(item);
    if (rev && revOk) pushClear(rev);
  }

  const terminalKeys = new Set(terminals.map(ptKey)), pinnedKeys = new Set(terminalKeys), pinnedSigPts: Point3[] = [];
  for (const furn of sigFurn) {
    let best: TrafficRoadNode | undefined, bestD2 = 30.25;
    for (const node of rawNodes) {
      const d2 = (furn.at[0] - node.at[0]) ** 2 + (furn.at[1] - node.at[2]) ** 2;
      if (d2 < bestD2) { bestD2 = d2; best = node; }
    }
    if (!best || pinnedSigPts.some((p) => (p[0] - best!.at[0]) ** 2 + (p[2] - best!.at[2]) ** 2 < 81)) continue;
    pinnedSigPts.push(best.at); pinnedKeys.add(ptKey(best.at));
    if (pinnedSigPts.length >= 28) break;
  }
  // Safe non-adjacent simplification passes collapse collinear vertices while preserving swept-lane clearance.
  const failedChords = new Set<string>();
  let simplified = { nodes: rawNodes, links: rawLinks };
  for (let pass = 0; pass < 10 && simplified.nodes.length > 205 && simplified.links.length > 265; pass++) {
    const next = simplifyRoadGraph(simplified.nodes, simplified.links, pinnedKeys, map, stops, profile.driveSide, scale, failedChords);
    if (next.nodes.length === simplified.nodes.length || next.nodes.length < 200 || next.links.length < 252) break;
    simplified = next;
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
  const signals: TrafficSignalSpec[] = [], signalledNodes = new Set<number>();
  for (const furn of sigFurn) {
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
    const ux = Math.cos(chosen.heading), uz = Math.sin(chosen.heading), nx = -uz * side, nz = ux * side;
    const poleCandidates: [number, number][] = [
      [0, halfW + 0.45], [0, halfW + 0.9], [0, -(halfW + 0.45)], [0, -(halfW + 0.9)],
      [-1.4, halfW + 0.3], [1.4, halfW + 0.3], [-1.4, -(halfW + 0.3)], [1.4, -(halfW + 0.3)],
      [0, 1.85], [0, -1.85], [-1.6, 1.5], [1.6, 1.5], [-1.6, -1.5], [1.6, -1.5],
    ];
    let poleAt: Point3 | undefined;
    for (const [along, lat] of poleCandidates) {
      const px = round3(chosen.at[0] + ux * along + nx * lat), pz = round3(chosen.at[2] + uz * along + nz * lat);
      if (polePointClear(map, stops, px, pz, scale)) { poleAt = [px, ROAD_Y, pz]; break; }
    }
    if (!poleAt) continue;
    signals.push({ id: `signal-${signals.length}`, node: bestNode, at: chosen.at, poleAt, heading: chosen.heading, cycleTicks, openTicks, offsetTicks: wave });
    if (signals.length >= 28) break;
  }

  // Real OSM pedestrian crossings matched to pruned road nodes.
  const crossings: TrafficCrossingSpec[] = [], crossedNodes = new Set<number>();
  for (const furn of map.furniture) {
    if (furn.kind !== "crossing") continue;
    const bestNode = nearestRoadNode(furn.at[0], furn.at[1], 5.0, crossedNodes);
    if (bestNode < 0) continue;
    const chosen = nodes[bestNode]!;
    if (crossings.some((c) => (c.at[0] - chosen.at[0]) ** 2 + (c.at[2] - chosen.at[2]) ** 2 < 64)) continue;
    crossedNodes.add(bestNode);
    crossings.push({ node: bestNode, at: chosen.at });
    if (crossings.length >= 30) break;
  }

  const bikeLinks: [Point3, Point3][] = [], tramOnlyLinks: [Point3, Point3][] = [];
  for (const way of ways) {
    if (way.kind !== "cycleway" || (way.flags & WAY_TUNNEL) || way.points.length < 2) continue;
    const a = atRoad(way.points[0]!), b = atRoad(way.points.at(-1)!);
    if (Math.hypot(b[0] - a[0], b[2] - a[2]) >= 3) bikeLinks.push([a, b]);
    if (bikeLinks.length >= 2) break;
  }
  for (const rail of map.rails) {
    if (rail.kind !== "tram" || rail.points.length < 2) continue;
    const mid: Point2 = [(rail.points[0]![0] + rail.points.at(-1)![0]) / 2, (rail.points[0]![1] + rail.points.at(-1)![1]) / 2];
    const nearRoad = roadIndex.nearest(mid);
    if (nearRoad && nearRoad.distance < 1.6) continue;
    const a = atRoad(rail.points[0]!), b = atRoad(rail.points.at(-1)!);
    if (Math.hypot(b[0] - a[0], b[2] - a[2]) >= 3) tramOnlyLinks.push([a, b]);
    if (tramOnlyLinks.length >= 2) break;
  }

  return { cityId: city.id, profile, nodes, links, parking, depots, taxiRanks, signals, crossings, bikeLinks, tramOnlyLinks };
}
