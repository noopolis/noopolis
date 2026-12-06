// Extracts destination parking places (OSM garages, surface parking lots, street bays), peripheral
// delivery depots, and taxi ranks from a baked CityMap, snapped onto the strongly connected road network.
import { insideRing } from "@noopolis/model";
import type { CityMap, MapWay } from "./city-map-data.ts";
import { ROAD_Y } from "./city-map-levels.ts";
import { ringArea, ringCentre } from "./city-map-plane.ts";
import type { Pins, WayIndex } from "./city-map-network.ts";
import type { City } from "./city-registry.ts";
import type { CityTrafficProfile, DriveSide } from "./city-traffic-config.ts";
import type { Point2 } from "./street-path-types.ts";

export type TrafficPlaceKind = "garage" | "surface" | "street" | "depot" | "taxi_rank";

export interface TrafficPlace {
  readonly id: string;
  readonly label: string;
  readonly kind: TrafficPlaceKind;
  readonly at: Point2;
  readonly heading: number;
  readonly capacity: number;
  readonly classes: readonly string[];
  readonly spots: readonly [number, number, number, number][];
}

export interface ExtractedTrafficPlaces {
  readonly parking: readonly TrafficPlace[];
  readonly depots: readonly TrafficPlace[];
  readonly taxiRanks: readonly TrafficPlace[];
}

const GARAGE_NAME = /(parkeergarage|parkhaus|tiefgarage|parking|garage|parcheggio|stationnement|coin park|navi park|trust park|europarking|駐車場)/i;
const TAXI_NAME = /taxi/i;

const round3 = (n: number): number => Math.round(n * 1000) / 1000;
const dist2 = (a: Point2, b: Point2): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const ptKey = ([x, z]: Point2): string => Math.round(x * 100).toString(36) + "." + Math.round(z * 100).toString(36);
const farEnough = (p: Point2, existing: readonly { at: Point2 }[], minGap: number): boolean =>
  existing.every((item) => dist2(p, item.at) >= minGap);

function segHeading(ways: readonly MapWay[], way: number, segment: number): number {
  const pts = ways[way]!.points;
  const a = pts[segment]!, b = pts[segment + 1] ?? a;
  return Math.atan2(b[1] - a[1], b[0] - a[0]);
}

/** Returns true when `(x, z)` lies inside any drawn building polygon of `map` (excluding courtyards/holes). */
export function pointInBuilding(map: CityMap, x: number, z: number): boolean {
  for (const b of map.buildingsNear(x, z, 0.25)) {
    if (b.hidden || b.outline) continue;
    const outer = b.rings[0];
    if (!outer?.length || !insideRing([x, z], outer)) continue;
    let inHole = false;
    for (let h = 1; h < b.rings.length; h++) {
      if (insideRing([x, z], b.rings[h]!)) { inHole = true; break; }
    }
    if (!inHole) return true;
  }
  return false;
}

/** Returns true when a vehicle footprint centered at `(x, z)` with `heading` does not intersect any building. */
export function spotClearOfBuildings(
  map: CityMap,
  x: number,
  z: number,
  heading: number,
  halfLen = 1.0,
  halfWidth = 0.48,
): boolean {
  if (pointInBuilding(map, x, z)) return false;
  const c = Math.cos(heading), s = Math.sin(heading);
  for (const dl of [-halfLen, halfLen]) {
    for (const dw of [-halfWidth, halfWidth]) {
      if (pointInBuilding(map, x + c * dl - s * dw, z + s * dl + c * dw)) return false;
    }
  }
  return true;
}

function makeCurbSpots(
  map: CityMap,
  center: Point2,
  heading: number,
  count: number,
  driveSide: DriveSide,
  spread = 2.1,
  lateral = 0.72,
): [number, number, number, number][] {
  const dx = Math.cos(heading), dz = Math.sin(heading);
  const side = driveSide === "left" ? -1 : 1;
  const nx = -dz * side, nz = dx * side;
  const out: [number, number, number, number][] = [];
  const visible = Math.min(count, 8);
  const half = (visible - 1) / 2;
  const laterals = [lateral, lateral * 0.55, -lateral, 0];
  for (let i = 0; i < visible; i++) {
    const along = (i - half) * spread;
    for (const lat of laterals) {
      const sx = round3(center[0] + dx * along + nx * lat);
      const sz = round3(center[1] + dz * along + nz * lat);
      if (spotClearOfBuildings(map, sx, sz, heading)) {
        out.push([sx, ROAD_Y, sz, round3(heading)]);
        break;
      }
    }
  }
  return out;
}

function makeLotSpots(
  map: CityMap,
  center: Point2,
  heading: number,
  count: number,
  driveSide: DriveSide,
  lotRing?: readonly Point2[],
): [number, number, number, number][] {
  const dx = Math.cos(heading), dz = Math.sin(heading);
  const side = driveSide === "left" ? -1 : 1;
  const nx = -dz * side, nz = dx * side;
  const visible = Math.min(count, 8);
  const cols = Math.min(4, visible);
  const out: [number, number, number, number][] = [];
  const tryGrid = (orig: Point2, flip: number): void => {
    for (let i = 0; i < visible && out.length < visible; i++) {
      const col = i % cols, row = Math.floor(i / cols);
      const along = (col - (cols - 1) / 2) * 2.1;
      const across = (row + 0.75) * 1.25 * flip;
      const sx = round3(orig[0] + dx * along + nx * across);
      const sz = round3(orig[1] + dz * along + nz * across);
      if (lotRing && !insideRing([sx, sz], lotRing)) continue;
      if (!spotClearOfBuildings(map, sx, sz, heading)) continue;
      if (out.some((p) => Math.hypot(p[0] - sx, p[2] - sz) < 1.6)) continue;
      out.push([sx, ROAD_Y, sz, round3(heading)]);
    }
  };
  if (lotRing) {
    const lotCenter = ringCentre(lotRing);
    tryGrid(lotCenter, 1);
    if (out.length < visible) tryGrid(lotCenter, -1);
  }
  if (!out.length) {
    tryGrid(center, 1);
    if (out.length < Math.min(2, visible)) tryGrid(center, -1);
  }
  if (!out.length) return makeCurbSpots(map, center, heading, visible, driveSide, 2.1, 0.72);
  return out;
}

/** Extracts parking places, depots and taxi ranks from `map`, pinning each onto `pins`. */
export function extractTrafficPlaces(
  map: CityMap,
  city: City,
  profile: CityTrafficProfile,
  ways: readonly MapWay[],
  roadIndex: WayIndex,
  mainIndex: WayIndex,
  pins: Pins,
  societyAnchorPoints: readonly Point2[],
): ExtractedTrafficPlaces {
  const usedCoords = new Set<string>();
  const pinOn = (index: WayIndex, target: Point2, maxDist: number): { at: Point2; heading: number; way: number } | null => {
    const hit = index.nearest(target);
    if (!hit || hit.distance > maxDist) return null;
    const pts = ways[hit.way]!.points;
    const a = pts[hit.segment]!, b = pts[hit.segment + 1]!;
    const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const step = 0.8 / segLen;
    let t = hit.t, at: Point2 = [round3(hit.at[0]), round3(hit.at[1])];
    for (let i = 1; usedCoords.has(ptKey(at)) && i < 10; i++) {
      t = Math.min(0.96, Math.max(0.04, hit.t + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * step));
      at = [round3(a[0] + (b[0] - a[0]) * t), round3(a[1] + (b[1] - a[1]) * t)];
    }
    usedCoords.add(ptKey(at));
    pins.add(hit.way, hit.segment, t, at);
    return { at, heading: segHeading(ways, hit.way, hit.segment), way: hit.way };
  };

  // 1. Garages, surface parking lots, and district street parking bays.
  const parking: TrafficPlace[] = [];
  const garageCandidates = map.buildings
    .filter((b) => !b.hidden && b.name && GARAGE_NAME.test(b.name))
    .map((b) => ({ b, area: ringArea(b.rings[0] ?? []) }))
    .sort((a, b) => b.area - a.area || a.b.index - b.b.index);
  for (const { b, area } of garageCandidates) {
    if (parking.length >= Math.floor(profile.maxParkingPlaces * 0.5)) break;
    if (!farEnough(b.centre, parking, 20)) continue;
    const snapped = pinOn(roadIndex, b.centre, 18);
    if (!snapped) continue;
    const cap = Math.max(8, Math.min(18, Math.round(area / 12) || 10));
    parking.push({
      id: `park-garage-${parking.length}`,
      label: b.name!,
      kind: "garage",
      at: snapped.at,
      heading: snapped.heading,
      capacity: cap,
      classes: ["parking", "loading"],
      spots: makeLotSpots(map, snapped.at, snapped.heading, cap, profile.driveSide),
    });
  }

  const surfaceCandidates = map.cover
    .filter((c) => c.kind === "parking" && (c.rings[0]?.length ?? 0) >= 3)
    .map((c, idx) => ({ c, idx, area: ringArea(c.rings[0] ?? []), centre: ringCentre(c.rings[0] ?? []) }))
    .sort((a, b) => b.area - a.area || a.idx - b.idx);
  for (const { c, area, centre } of surfaceCandidates) {
    if (parking.length >= Math.floor(profile.maxParkingPlaces * 0.75)) break;
    if (!farEnough(centre, parking, 18)) continue;
    const snapped = pinOn(roadIndex, centre, 14);
    if (!snapped) continue;
    const cap = Math.max(4, Math.min(12, Math.round(area / 6) || 6));
    const streetName = ways[snapped.way]?.name;
    parking.push({
      id: `park-lot-${parking.length}`,
      label: c.name ?? (streetName ? `${streetName} Parking` : `Parking Lot ${parking.length + 1}`),
      kind: "surface",
      at: snapped.at,
      heading: snapped.heading,
      capacity: cap,
      classes: ["parking", "loading"],
      spots: makeLotSpots(map, snapped.at, snapped.heading, cap, profile.driveSide, c.rings[0]),
    });
  }

  const districtSeeds: Point2[] = [
    ...city.areas.filter((a) => a.role === "district" || a.role === "neighbourhood").map((a) => a.at),
    ...societyAnchorPoints,
  ];
  for (const seed of districtSeeds) {
    if (parking.length >= profile.maxParkingPlaces) break;
    if (!farEnough(seed, parking, 18)) continue;
    const snapped = pinOn(roadIndex, seed, 16);
    if (!snapped) continue;
    const streetName = ways[snapped.way]?.name;
    const cap = 5;
    parking.push({
      id: `park-street-${parking.length}`,
      label: streetName ? `${streetName} Street Parking` : `Street Parking ${parking.length + 1}`,
      kind: "street",
      at: snapped.at,
      heading: snapped.heading,
      capacity: cap,
      classes: ["parking", "loading"],
      spots: makeCurbSpots(map, snapped.at, snapped.heading, cap, profile.driveSide),
    });
  }

  // 2. Peripheral delivery depots on main arterial roads.
  const depots: TrafficPlace[] = [];
  const [minX, maxX, minZ, maxZ] = map.bounds;
  const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
  const depotSeeds: Point2[] = [
    [minX + (maxX - minX) * 0.14, cz],
    [maxX - (maxX - minX) * 0.14, cz],
    [cx, minZ + (maxZ - minZ) * 0.14],
    [cx, maxZ - (maxZ - minZ) * 0.14],
    [minX + (maxX - minX) * 0.25, minZ + (maxZ - minZ) * 0.25],
    [maxX - (maxX - minX) * 0.25, maxZ - (maxZ - minZ) * 0.25],
  ];
  for (const seed of depotSeeds) {
    if (depots.length >= profile.maxDepots) break;
    const snapped = pinOn(mainIndex, seed, 45) ?? pinOn(roadIndex, seed, 80);
    if (!snapped || !farEnough(snapped.at, depots, 25)) continue;
    const streetName = ways[snapped.way]?.name;
    depots.push({
      id: `depot-${depots.length}`,
      label: streetName ? `${streetName} Delivery Depot` : `Delivery Depot ${depots.length + 1}`,
      kind: "depot",
      at: snapped.at,
      heading: snapped.heading,
      capacity: Math.max(8, profile.vanCount),
      classes: ["depot", "loading"],
      spots: makeLotSpots(map, snapped.at, snapped.heading, 6, profile.driveSide),
    });
  }

  // 3. Taxi ranks at main station, OSM taxi places, landmarks, districts and quarters.
  const taxiRanks: TrafficPlace[] = [];
  const osmTaxiSeeds: { label?: string; at: Point2 }[] = [];
  for (const b of map.buildings) {
    if (!b.hidden && b.name && TAXI_NAME.test(b.name)) osmTaxiSeeds.push({ label: b.name, at: b.centre });
  }
  const rankSeeds: { label?: string; at: Point2 }[] = [
    { label: `${city.definition.name} Station Taxi Rank`, at: city.arrival },
    ...osmTaxiSeeds,
    ...city.areas.filter((a) => a.role === "landmark" || a.role === "district").map((a) => ({ label: `${a.name} Taxi Rank`, at: a.at })),
    ...city.quarters.map((at, i) => ({ label: `${city.definition.name} Quarter ${i + 1} Taxi Rank`, at })),
  ];
  for (const seed of rankSeeds) {
    if (taxiRanks.length >= profile.maxTaxiRanks) break;
    if (!farEnough(seed.at, taxiRanks, 15)) continue;
    const snapped = pinOn(roadIndex, seed.at, 22);
    if (!snapped) continue;
    const cap = Math.max(6, Math.ceil((profile.taxiCount / profile.maxTaxiRanks) * 1.6));
    taxiRanks.push({
      id: `taxi-rank-${taxiRanks.length}`,
      label: seed.label ?? `Taxi Rank ${taxiRanks.length + 1}`,
      kind: "taxi_rank",
      at: snapped.at,
      heading: snapped.heading,
      capacity: cap,
      classes: ["taxi_rank"],
      spots: makeCurbSpots(map, snapped.at, snapped.heading, Math.min(cap, 6), profile.driveSide, 2.0, 0.72),
    });
  }

  return { parking, depots, taxiRanks };
}
