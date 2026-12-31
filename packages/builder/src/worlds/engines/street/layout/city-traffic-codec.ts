// Packs and unpacks baked real-city road traffic plans (traffic.json) with fast stop-obstacle validation.
import { simplifiedWays } from "./city-map-simplify.ts";
import type { CityMap } from "./city-map-data.ts";
import type { CityTrafficProfile } from "./city-traffic-config.ts";
import { mainRoadComponent } from "./city-traffic-clearance.ts";
import { pointHitsStop, type CityStopObstacles, type StopFootprintBox } from "./city-stop-obstacles.ts";
import {
  CITY_TRAFFIC_VERSION, type BakedCityTrafficFile, type BakedTrafficPlace,
} from "./city-traffic-format.ts";
import type { TrafficPlace, TrafficPlaceKind } from "./city-traffic-places.ts";
import type { Point2, Point3 } from "./street-path-types.ts";
import { HALF_STEP, roadLaneOffset } from "./street-road-curves.ts";
import { sideStreetShare } from "./through-traffic.ts";

export interface TrafficRoadNode { readonly index: number; readonly at: Point3; readonly heading: number }
export interface TrafficRoadLink {
  readonly from: number; readonly to: number; readonly section: string;
  readonly classes: readonly string[]; readonly lanes: number; readonly oneway: boolean;
  readonly half?: number | undefined;
}
export interface TrafficSignalSpec {
  readonly id: string; readonly node: number; readonly at: Point3; readonly poleAt: Point3;
  readonly heading: number; readonly cycleTicks: number; readonly openTicks: number; readonly offsetTicks: number;
}
export interface TrafficCrossingSpec { readonly node: number; readonly at: Point3 }
export interface CityRoadTrafficPlan {
  readonly cityId: string; readonly profile: CityTrafficProfile;
  readonly nodes: readonly TrafficRoadNode[]; readonly links: readonly TrafficRoadLink[];
  readonly parking: readonly TrafficPlace[]; readonly depots: readonly TrafficPlace[]; readonly taxiRanks: readonly TrafficPlace[];
  readonly signals: readonly TrafficSignalSpec[]; readonly crossings: readonly TrafficCrossingSpec[];
  readonly bikeLinks: readonly [Point3, Point3][]; readonly tramOnlyLinks: readonly [Point3, Point3][];
}

const p2 = (v: readonly number[]): Point2 => [v[0] ?? 0, v[1] ?? 0];
const p3 = (v: readonly number[]): Point3 => [v[0] ?? 0, v[1] ?? 0, v[2] ?? 0];
const p4 = (v: readonly number[]): [number, number, number, number] => [v[0] ?? 0, v[1] ?? 0, v[2] ?? 0, v[3] ?? 0];
const PLACE_KINDS = new Set<TrafficPlaceKind>(["surface", "garage", "street", "depot", "taxi_rank"]);
const toPlaceKind = (k: string): TrafficPlaceKind => (PLACE_KINDS.has(k as TrafficPlaceKind) ? (k as TrafficPlaceKind) : "street");

interface DecodedTraffic {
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

const decodedCache = new WeakMap<BakedCityTrafficFile, DecodedTraffic>();

function decodeBaked(baked: BakedCityTrafficFile): DecodedTraffic {
  const hit = decodedCache.get(baked);
  if (hit) return hit;
  const decodePlace = (tp: BakedTrafficPlace): TrafficPlace => ({
    id: tp.id, label: tp.label, kind: toPlaceKind(tp.kind), at: p2(tp.at),
    heading: tp.heading, capacity: tp.capacity, classes: tp.classes, spots: tp.spots.map(p4),
  });
  const decoded: DecodedTraffic = {
    nodes: baked.nodes.map((n) => ({ index: n.index, at: p3(n.at), heading: n.heading })),
    links: baked.links,
    parking: baked.parking.map(decodePlace),
    depots: baked.depots.map(decodePlace),
    taxiRanks: baked.taxiRanks.map(decodePlace),
    signals: baked.signals.map((s) => ({
      id: s.id, node: s.node, at: p3(s.at), poleAt: p3(s.poleAt), heading: s.heading,
      cycleTicks: s.cycleTicks, openTicks: s.openTicks, offsetTicks: s.offsetTicks,
    })),
    crossings: baked.crossings.map((c) => ({ node: c.node, at: p3(c.at) })),
    bikeLinks: baked.bikeLinks.map((pair) => [p3(pair[0] ?? []), p3(pair[1] ?? [])]),
    tramOnlyLinks: baked.tramOnlyLinks.map((pair) => [p3(pair[0] ?? []), p3(pair[1] ?? [])]),
  };
  decodedCache.set(baked, decoded);
  return decoded;
}

const fnvMix = (h: number, v: number): number => Math.imul(h ^ (Math.round(v * 20) | 0), 16777619) >>> 0;

/** Compact deterministic fingerprint of placed transit stop obstacles (boxes and waiting poses). */
export function stopObstaclesHash(stops: CityStopObstacles): string {
  let h = 2166136261;
  h = fnvMix(h, stops.boxes.length);
  h = fnvMix(h, stops.waits.length);
  for (let i = 0; i < stops.boxes.length; i++) {
    const b = stops.boxes[i]!;
    h = fnvMix(fnvMix(fnvMix(fnvMix(h, b.minX), b.maxX), b.minZ), b.maxZ);
  }
  for (let i = 0; i < stops.waits.length; i++) {
    const w = stops.waits[i]!;
    h = fnvMix(fnvMix(h, w[0]), w[1]);
  }
  return h.toString(16).padStart(8, "0");
}

/** Packs a computed road traffic plan with its map/stop fingerprint for `traffic.json`. */
export function packBakedTraffic(
  map: CityMap,
  plan: CityRoadTrafficPlan,
  stops: CityStopObstacles,
  scale: number,
): BakedCityTrafficFile {
  return {
    version: CITY_TRAFFIC_VERSION,
    buildings: map.buildings.length,
    ways: map.ways.length,
    scale: Math.round(scale * 1000) / 1000,
    stopHash: stopObstaclesHash(stops),
    nodes: plan.nodes,
    links: plan.links,
    parking: plan.parking,
    depots: plan.depots,
    taxiRanks: plan.taxiRanks,
    signals: plan.signals,
    crossings: plan.crossings,
    bikeLinks: plan.bikeLinks,
    tramOnlyLinks: plan.tramOnlyLinks,
  };
}

function segHitsBoxes(ax: number, az: number, bx: number, bz: number, boxes: readonly StopFootprintBox[], pad: number): boolean {
  const dx = bx - ax, dz = bz - az, len2 = dx * dx + dz * dz;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i]!;
    const minX = b.minX - pad, maxX = b.maxX + pad, minZ = b.minZ - pad, maxZ = b.maxZ + pad;
    if (Math.max(ax, bx) < minX || Math.min(ax, bx) > maxX || Math.max(az, bz) < minZ || Math.min(az, bz) > maxZ) continue;
    let t0 = 0, t1 = 1;
    const clip = (p: number, q: number): boolean => {
      if (Math.abs(p) < 1e-12) return q >= 0;
      const r = q / p;
      if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
      else { if (r < t0) return false; if (r < t1) t1 = r; }
      return true;
    };
    if (clip(-dx, ax - minX) && clip(dx, maxX - ax) && clip(-dz, az - minZ) && clip(dz, maxZ - az) && t0 <= t1) return true;
    if (len2 > 1e-9) {
      const cx = (b.minX + b.maxX) * 0.5, cz = (b.minZ + b.maxZ) * 0.5;
      const t = Math.max(0, Math.min(1, ((cx - ax) * dx + (cz - az) * dz) / len2));
      const px = ax + dx * t, pz = az + dz * t;
      if (px >= minX && px <= maxX && pz >= minZ && pz <= maxZ) return true;
    }
  }
  return false;
}

function linkClearOfStops(
  stops: CityStopObstacles, ax: number, az: number, bx: number, bz: number, side: number, scale: number,
): boolean {
  const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
  if (len < 1e-4) return true;
  const rx = -(dz / len) * side, rz = (dx / len) * side;
  const laneOff = 0.56 * scale, halfW = 0.55 * scale;
  const lax = ax + rx * laneOff, laz = az + rz * laneOff, lbx = bx + rx * laneOff, lbz = bz + rz * laneOff;
  if (stops.boxes.length && segHitsBoxes(lax, laz, lbx, lbz, stops.boxes, halfW + 0.11 * scale)) return false;
  const waitR2 = (halfW + 0.36 * scale) ** 2, len2 = dx * dx + dz * dz;
  for (let i = 0; i < stops.waits.length; i++) {
    const w = stops.waits[i]!;
    const t = Math.max(0, Math.min(1, ((w[0] - lax) * dx + (w[1] - laz) * dz) / len2));
    const qx = lax + dx * t - w[0], qz = laz + dz * t - w[1];
    if (qx * qx + qz * qz < waitR2) return false;
  }
  return true;
}

function spotClearOfStops(stops: CityStopObstacles, x: number, z: number, heading: number, scale: number): boolean {
  const c = Math.cos(heading), s = Math.sin(heading), hl = 1.25 * scale, hw = 0.55 * scale, wr = 0.42 * scale;
  const pts: [number, number][] = [
    [x, z], [x + c * hl - s * hw, z + s * hl + c * hw], [x + c * hl + s * hw, z + s * hl - c * hw],
    [x - c * hl - s * hw, z - s * hl + c * hw], [x - c * hl + s * hw, z - s * hl - c * hw],
  ];
  for (const [px, pz] of pts) if (pointHitsStop(stops, px, pz, 0.12, wr)) return false;
  return true;
}

/**
 * Unpacks a baked `traffic.json` when it matches `map` and `scale`. When `stops` matches the bake
 * (or is empty), returns immediately in < 1 ms; when extra stops exist (e.g. from a transit branch),
 * filters only the baked edges/spots/poles against those stops in < 2 ms, or returns null to rebuild.
 */
export function unpackBakedTraffic(
  baked: BakedCityTrafficFile | undefined,
  map: CityMap,
  cityId: string,
  profile: CityTrafficProfile,
  stops: CityStopObstacles,
  scale: number,
): CityRoadTrafficPlan | null {
  if (!baked || baked.version !== CITY_TRAFFIC_VERSION) return null;
  if (baked.buildings !== map.buildings.length || baked.ways !== map.ways.length) return null;
  if (Math.abs(baked.scale - scale) > 0.05) return null;

  const dec = decodeBaked(baked);
  const hasStops = stops.boxes.length > 0 || stops.waits.length > 0;
  if (!hasStops || stopObstaclesHash(stops) === baked.stopHash) {
    return {
      cityId, profile, nodes: dec.nodes, links: dec.links,
      parking: dec.parking, depots: dec.depots, taxiRanks: dec.taxiRanks,
      signals: dec.signals, crossings: dec.crossings,
      bikeLinks: dec.bikeLinks, tramOnlyLinks: dec.tramOnlyLinks,
    };
  }

  // Fast stop-only filter when a society places different stops than the bake.
  const side = profile.driveSide === "left" ? -1 : 1;
  const keptLinks = dec.links.filter((l) => {
    const a = dec.nodes[l.from]!.at, b = dec.nodes[l.to]!.at;
    return linkClearOfStops(stops, a[0], a[2], b[0], b[2], side, scale);
  });
  const scc = mainRoadComponent(keptLinks, dec.nodes.length);
  if (scc.size < 180) return null;
  const links = keptLinks.filter((l) => scc.has(l.from) && scc.has(l.to));
  if (links.length < 220) return null;
  const filterPlaces = (list: readonly TrafficPlace[]): TrafficPlace[] =>
    list
      .map((tp) => ({ ...tp, spots: tp.spots.filter((s) => spotClearOfStops(stops, s[0], s[2], s[3], scale)) }))
      .filter((tp) => tp.spots.length > 0);
  const parking = filterPlaces(dec.parking);
  const depots = filterPlaces(dec.depots);
  const taxiRanks = filterPlaces(dec.taxiRanks);
  if (parking.length < 6 || !depots.length || !taxiRanks.length) return null;
  const signals = dec.signals.filter((sig) => scc.has(sig.node) && !pointHitsStop(stops, sig.poleAt[0], sig.poleAt[2], 0.28, 0.5 * scale));
  const crossings = dec.crossings.filter((c) => scc.has(c.node));
  return {
    cityId, profile, nodes: dec.nodes, links, parking, depots, taxiRanks, signals, crossings,
    bikeLinks: dec.bikeLinks, tramOnlyLinks: dec.tramOnlyLinks,
  };
}

/** The car roads as a session file holds them. */
export interface SessionTrafficRoadMeta {
  readonly nodes: string; readonly links: string; readonly offsets?: string | undefined;
  readonly kerbRadiusU?: number | undefined; readonly mergeTaperRatio?: number | undefined;
  readonly signalNodes?: Readonly<Record<number, number>> | undefined;
  /** "1" for each link of a side street, and how much through traffic one takes beside a main street. */
  readonly sides?: string | undefined; readonly sideShare?: number | undefined;
  /** How wide each link's carriageway is without its cycle lanes: half of it, a base 36 digit a link (`HALF_STEP`). */
  halves?: string | undefined;
  /** The streets under the bus lines (`packBusStreets`). */
  busStreets?: string | undefined;
  /** The way each bus line is driven there (`packBusLines`). */
  busLines?: string | undefined;
}

/** Packs road geometry, per-link lane offsets and local norms into compact session settings metadata. */
export function packSessionTrafficRoad(
  plan: CityRoadTrafficPlan,
  residentScale: number,
  kerbRadiusU: number,
  mergeTaperRatio: number,
): SessionTrafficRoadMeta {
  const round2 = (n: number): number => Math.round(n * 100) / 100;
  const flatNodes: number[] = [], flatLinks: number[] = [], flatOffsets: number[] = [];
  let halves = "";
  for (const node of plan.nodes) flatNodes.push(round2(node.at[0]), round2(node.at[2]));
  for (const link of plan.links) {
    flatLinks.push(link.from, link.to);
    const half = link.half ?? (link.section.startsWith("rm/") ? link.lanes * 0.65 : link.oneway ? 0.75 : 1.05);
    flatOffsets.push(round2(roadLaneOffset(half, link.lanes, link.oneway, residentScale)));
    halves += Math.min(35, Math.floor(half / HALF_STEP + 1e-6)).toString(36);
  }
  const signalNodes: Record<number, number> = {};
  for (let i = 0; i < plan.signals.length; i++) signalNodes[plan.signals[i]!.node] = i;
  return {
    nodes: flatNodes.join(","),
    links: flatLinks.join(","),
    offsets: flatOffsets.join(","),
    halves,
    kerbRadiusU: round2(kerbRadiusU),
    mergeTaperRatio: round2(mergeTaperRatio),
    sides: plan.links.map((link) => (link.section.startsWith("rm/") ? 0 : 1)).join(""),
    sideShare: round2(sideStreetShare(plan.cityId)),
    ...(Object.keys(signalNodes).length ? { signalNodes } : {}),
  };
}

/** The navigation section and street name of each directed link, in the order of the packed roads. */
export function accidentSections(plan: CityRoadTrafficPlan, map: CityMap) {
  const ways = simplifiedWays(map, .22), names: Record<string, string> = {};
  const sections = plan.links.map(({ section }) => {
    const name = ways[Number(section.split("/")[1])]?.name;
    if (name) names[section] = name;
    return section;
  });
  return { city: map.city, sections, names };
}
