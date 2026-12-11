// Extracts destination parking places (OSM garages, surface parking lots, street bays), peripheral
// delivery depots, and taxi ranks from a baked CityMap, snapped onto the strongly connected road network.
import { insideRing } from "@noopolis/model";
import { metres, VEHICLE_SIZES } from "../../../shared/layout/index.ts";
import type { CityMap, MapWay } from "./city-map-data.ts";
import { ROAD_Y } from "./city-map-levels.ts";
import { ringArea, ringCentre } from "./city-map-plane.ts";
import type { Pins, WayIndex } from "./city-map-network.ts";
import type { City } from "./city-registry.ts";
import type { CityTrafficProfile, DriveSide } from "./city-traffic-config.ts";
import { spotFootprintClear } from "./city-traffic-clearance.ts";
import { EMPTY_STOP_OBSTACLES, pointHitsStop, type CityStopObstacles } from "./city-stop-obstacles.ts";
import { stopClearanceIndex } from "./city-stop-clearance.ts";
import type { Point2 } from "./street-path-types.ts";

export type TrafficPlaceKind = "garage" | "surface" | "street" | "depot" | "taxi_rank";

export interface TrafficPlace {
  readonly id: string; readonly label: string; readonly kind: TrafficPlaceKind;
  readonly at: Point2; readonly heading: number; readonly capacity: number;
  readonly classes: readonly string[]; readonly spots: readonly [number, number, number, number][];
}

export interface ExtractedTrafficPlaces {
  readonly parking: readonly TrafficPlace[]; readonly depots: readonly TrafficPlace[]; readonly taxiRanks: readonly TrafficPlace[];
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

/** Returns true when `(x, z)` lies inside any ground-level building polygon of `map`. */
export const pointInBuilding = (map: CityMap, x: number, z: number): boolean =>
  stopClearanceIndex(map).inGroundBuilding(x, z);

/** Returns true when the segment from `(ax, az)` to `(bx, bz)` clears every ground-level building polygon in `map`. */
export const segmentClearOfBuildings = (
  map: CityMap, ax: number, az: number, bx: number, bz: number,
): boolean => !pointInBuilding(map, ax, az) && !pointInBuilding(map, bx, bz) && !stopClearanceIndex(map).segmentHitsBuilding([ax, az], [bx, bz]);

/** Returns true when a vehicle footprint centered at `(x, z)` with `heading` does not intersect any ground building. */
export const spotClearOfBuildings = (
  map: CityMap, x: number, z: number, heading: number, halfLen = 1.0, halfWidth = 0.48,
): boolean => spotFootprintClear(map, EMPTY_STOP_OBSTACLES, x, z, heading, halfLen, halfWidth);

const spotFarEnough = (x: number, z: number, existing: readonly [number, number][], minGap: number): boolean => {
  const min2 = minGap * minGap;
  for (const [ex, ez] of existing) {
    const dx = x - ex, dz = z - ez;
    if (dx * dx + dz * dz < min2) return false;
  }
  return true;
};

function sampleWayAt(pts: readonly Point2[], seg: number, t: number, delta: number): { at: Point2; heading: number } | null {
  let s = seg;
  const p0 = pts[s]!, p1 = pts[s + 1];
  if (!p1) return null;
  let cx = p0[0] + (p1[0] - p0[0]) * t, cz = p0[1] + (p1[1] - p0[1]) * t;
  let rem = Math.abs(delta);
  const dir = delta >= 0 ? 1 : -1;
  while (rem > 1e-6) {
    const target = dir > 0 ? pts[s + 1]! : pts[s]!;
    const dx = target[0] - cx, dz = target[1] - cz, d = Math.hypot(dx, dz);
    if (d >= rem) {
      const f = d > 1e-6 ? rem / d : 0;
      return { at: [cx + dx * f, cz + dz * f], heading: Math.atan2((pts[s + 1]![1] - pts[s]![1]), (pts[s + 1]![0] - pts[s]![0])) };
    }
    rem -= d; cx = target[0]; cz = target[1]; s += dir;
    if (s < 0 || s + 1 >= pts.length) return null;
  }
  return { at: [cx, cz], heading: Math.atan2(pts[s + 1]![1] - pts[s]![1], pts[s + 1]![0] - pts[s]![0]) };
}

// A parked car's half length and half width, and the pitch of a row of bays: a full-size saloon (vehicle-sizes.ts)
// with a metre between bumpers, in world units at `scale`.
export const parkedHalfSize = (scale: number): [number, number] =>
  [round3(metres(VEHICLE_SIZES.sedan.length) / 2 * scale), round3(metres(VEHICLE_SIZES.sedan.width) / 2 * scale)];
const parkedPitch = (scale: number): number => round3(metres(VEHICLE_SIZES.sedan.length + 1) * scale);

function makeCurbSpots(
  map: CityMap,
  ways: readonly MapWay[],
  snapped: SnappedCandidate,
  count: number,
  driveSide: DriveSide,
  usedSpots: readonly [number, number][],
  stops: CityStopObstacles,
  scale: number,
  spread = parkedPitch(scale),
  lateral = 0.72,
): [number, number, number, number][] {
  const clearance = stopClearanceIndex(map);
  const side = driveSide === "left" ? -1 : 1;
  const pts = ways[snapped.way]!.points;
  const out: [number, number, number, number][] = [];
  const visible = Math.min(count, 8);
  const [halfLen, halfWidth] = parkedHalfSize(scale);
  const deltas: number[] = [0];
  for (let k = 1; k <= visible; k++) deltas.push(k * spread, -k * spread);
  for (const delta of deltas) {
    if (out.length >= visible) break;
    const sample = sampleWayAt(pts, snapped.segment, snapped.t, delta);
    if (!sample) continue;
    const road = clearance.nearestRoad(sample.at[0], sample.at[1]);
    if (!road) continue;
    const dx = Math.cos(sample.heading), dz = Math.sin(sample.heading);
    const nx = -dz * side, nz = dx * side;
    // The whole car stays on the carriageway, its kerb-side flank inside the road's edge.
    const capLat = Math.max(0, road.half - halfWidth - 0.04);
    const l1 = Math.min(lateral, capLat);
    const laterals = [l1, Math.min(lateral * 0.55, capLat), Math.min(lateral * 0.3, capLat), -l1, 0];
    for (const lat of laterals) {
      const sx = round3(sample.at[0] + nx * lat);
      const sz = round3(sample.at[1] + nz * lat);
      const hit = clearance.nearestRoad(sx, sz);
      if (!hit || hit.dist > hit.half) continue;
      if (!spotFootprintClear(map, stops, sx, sz, sample.heading, halfLen, halfWidth, scale)) continue;
      if (!spotClearOfBuildings(map, sx, sz, sample.heading)) continue;
      if (!spotFarEnough(sx, sz, usedSpots, 2.6)) continue;
      if (out.some((p) => Math.hypot(p[0] - sx, p[2] - sz) < spread * .95)) continue;
      out.push([sx, ROAD_Y, sz, round3(sample.heading)]);
      break;
    }
  }
  return out;
}

function makeLotSpots(
  map: CityMap,
  ways: readonly MapWay[],
  snapped: SnappedCandidate,
  count: number,
  driveSide: DriveSide,
  usedSpots: readonly [number, number][],
  stops: CityStopObstacles,
  scale: number,
  lotRing: readonly Point2[],
): [number, number, number, number][] {
  const heading = snapped.heading;
  const dx = Math.cos(heading), dz = Math.sin(heading);
  const side = driveSide === "left" ? -1 : 1;
  const nx = -dz * side, nz = dx * side;
  const visible = Math.min(count, 8);
  const cols = Math.min(4, visible);
  const out: [number, number, number, number][] = [];
  const [halfLen, halfWidth] = parkedHalfSize(scale), pitch = parkedPitch(scale);
  const tryGrid = (orig: Point2, flip: number): void => {
    for (let i = 0; i < visible && out.length < visible; i++) {
      const col = i % cols, row = Math.floor(i / cols);
      const along = (col - (cols - 1) / 2) * pitch;
      const across = (row + 0.75) * 2 * (halfWidth + .2 * scale) * flip;
      const sx = round3(orig[0] + dx * along + nx * across);
      const sz = round3(orig[1] + dz * along + nz * across);
      if (!insideRing([sx, sz], lotRing)) continue;
      if (!spotFootprintClear(map, stops, sx, sz, heading, halfLen, halfWidth, scale)) continue;
      if (!spotClearOfBuildings(map, sx, sz, heading)) continue;
      if (!spotFarEnough(sx, sz, usedSpots, 2.6)) continue;
      if (out.some((p) => Math.hypot(p[0] - sx, p[2] - sz) < 2 * (halfWidth + .1 * scale))) continue;
      out.push([sx, ROAD_Y, sz, round3(heading)]);
    }
  };
  const lotCenter = ringCentre(lotRing);
  tryGrid(lotCenter, 1);
  if (out.length < visible) tryGrid(lotCenter, -1);
  if (!out.length) return makeCurbSpots(map, ways, snapped, visible, driveSide, usedSpots, stops, scale);
  return out;
}

interface SnappedCandidate {
  readonly way: number; readonly segment: number; readonly t: number; readonly at: Point2; readonly heading: number;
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
  stops: CityStopObstacles = EMPTY_STOP_OBSTACLES,
  scale = 0.72,
  segmentAllowed?: (way: number, segment: number) => boolean,
): ExtractedTrafficPlaces {
  const clearance = stopClearanceIndex(map);
  const usedCoords = new Set<string>();
  const allPlaces: TrafficPlace[] = [];
  const allSpots: [number, number][] = [];
  const CROSS_CATEGORY_GAP = 15;
  const centerBlocked = (x: number, z: number): boolean =>
    pointInBuilding(map, x, z) || clearance.inWater(x, z, 0.1) || pointHitsStop(stops, x, z, 0.15, 0.45 * scale);

  const SNAP_OFFSETS: readonly Point2[] = [[0, 0], [8, 0], [-8, 0], [0, 8], [0, -8], [14, 14], [-14, 14], [14, -14], [-14, -14]];

  const snapOn = (index: WayIndex, target: Point2, maxDist: number): SnappedCandidate | null => {
    for (const [ox, oz] of SNAP_OFFSETS) {
      const probe: Point2 = [target[0] + ox, target[1] + oz];
      const hit = index.nearest(probe);
      if (!hit || dist2(hit.at, target) > maxDist + 14) continue;
      if (segmentAllowed && !segmentAllowed(hit.way, hit.segment)) continue;
      const pts = ways[hit.way]!.points;
      const a = pts[hit.segment]!, b = pts[hit.segment + 1]!;
      const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const step = 0.8 / segLen;
      let t = hit.t, at: Point2 = [round3(hit.at[0]), round3(hit.at[1])];
      for (let i = 1; (usedCoords.has(ptKey(at)) || centerBlocked(at[0], at[1])) && i < 12; i++) {
        t = Math.min(0.96, Math.max(0.04, hit.t + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * step));
        at = [round3(a[0] + (b[0] - a[0]) * t), round3(a[1] + (b[1] - a[1]) * t)];
      }
      if (!usedCoords.has(ptKey(at)) && !centerBlocked(at[0], at[1])) {
        return { way: hit.way, segment: hit.segment, t, at, heading: segHeading(ways, hit.way, hit.segment) };
      }
    }
    return null;
  };

  const acceptPlace = (
    snapped: SnappedCandidate,
    place: Omit<TrafficPlace, "at" | "heading">,
    minGap: number,
  ): TrafficPlace | null => {
    if (!place.spots.length) return null;
    if (!farEnough(snapped.at, allPlaces, Math.max(CROSS_CATEGORY_GAP, minGap))) return null;
    const accepted: TrafficPlace = { ...place, at: snapped.at, heading: snapped.heading };
    usedCoords.add(ptKey(snapped.at));
    pins.add(snapped.way, snapped.segment, snapped.t, snapped.at);
    allPlaces.push(accepted);
    for (const s of accepted.spots) allSpots.push([s[0], s[2]]);
    return accepted;
  };

  // 1. Garages, surface parking lots, and district street parking bays (snapped strictly onto clear SCC segments).
  const parking: TrafficPlace[] = [];
  const garageCandidates = map.buildings
    .filter((b) => !b.hidden && b.name && GARAGE_NAME.test(b.name))
    .map((b) => ({ b, area: ringArea(b.rings[0] ?? []) }))
    .sort((a, b) => b.area - a.area || a.b.index - b.b.index);
  for (const { b, area } of garageCandidates) {
    if (parking.length >= Math.floor(profile.maxParkingPlaces * 0.5)) break;
    if (!farEnough(b.centre, allPlaces, 20)) continue;
    const snapped = snapOn(roadIndex, b.centre, 18);
    if (!snapped || !farEnough(snapped.at, allPlaces, 18)) continue;
    const cap = Math.max(8, Math.min(18, Math.round(area / 12) || 10));
    const spots = makeCurbSpots(map, ways, snapped, cap, profile.driveSide, allSpots, stops, scale);
    const added = acceptPlace(snapped, {
      id: `park-garage-${parking.length}`,
      label: b.name!,
      kind: "garage",
      capacity: cap,
      classes: ["parking", "loading"],
      spots,
    }, 18);
    if (added) parking.push(added);
  }

  const surfaceCandidates = map.cover
    .filter((c) => c.kind === "parking" && (c.rings[0]?.length ?? 0) >= 3)
    .map((c, idx) => ({ c, idx, area: ringArea(c.rings[0] ?? []), centre: ringCentre(c.rings[0] ?? []) }))
    .sort((a, b) => b.area - a.area || a.idx - b.idx);
  for (const { c, area, centre } of surfaceCandidates) {
    if (parking.length >= Math.floor(profile.maxParkingPlaces * 0.75)) break;
    if (!farEnough(centre, allPlaces, 18)) continue;
    const snapped = snapOn(roadIndex, centre, 14);
    if (!snapped || !farEnough(snapped.at, allPlaces, 18)) continue;
    const cap = Math.max(4, Math.min(12, Math.round(area / 6) || 6));
    const streetName = ways[snapped.way]?.name;
    const spots = makeLotSpots(map, ways, snapped, cap, profile.driveSide, allSpots, stops, scale, c.rings[0]!);
    const added = acceptPlace(snapped, {
      id: `park-lot-${parking.length}`,
      label: c.name ?? (streetName ? `${streetName} Parking` : `Parking Lot ${parking.length + 1}`),
      kind: "surface",
      capacity: cap,
      classes: ["parking", "loading"],
      spots,
    }, 18);
    if (added) parking.push(added);
  }

  const [minX, maxX, minZ, maxZ] = map.bounds;
  const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
  const gridSeeds: Point2[] = [];
  for (const fx of [0.25, 0.5, 0.75]) {
    for (const fz of [0.25, 0.5, 0.75]) {
      gridSeeds.push([minX + (maxX - minX) * fx, minZ + (maxZ - minZ) * fz]);
    }
  }
  const clearCarWays: number[] = [];
  for (let w = 0; w < ways.length; w++) {
    const way = ways[w]!;
    if ((way.kind !== "main" && way.kind !== "street") || way.points.length < 2) continue;
    if (segmentAllowed && !segmentAllowed(w, Math.floor((way.points.length - 1) / 2))) continue;
    clearCarWays.push(w);
  }
  const clearFallbackSeeds: Point2[] = [];
  const stride = Math.max(1, Math.floor(clearCarWays.length / 60));
  for (let k = 0; k < clearCarWays.length; k += stride) {
    const way = ways[clearCarWays[k]!]!, mid = Math.floor((way.points.length - 1) / 2);
    const a = way.points[mid]!, b = way.points[mid + 1]!;
    clearFallbackSeeds.push([(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5]);
  }
  const districtSeeds: Point2[] = [
    ...city.areas.filter((a) => a.role === "district" || a.role === "neighbourhood" || a.role === "landmark").map((a) => a.at),
    ...city.quarters,
    ...societyAnchorPoints,
    ...gridSeeds,
    ...clearFallbackSeeds,
  ];
  for (const seed of districtSeeds) {
    if (parking.length >= profile.maxParkingPlaces) break;
    if (!farEnough(seed, allPlaces, 18)) continue;
    const snapped = snapOn(roadIndex, seed, 32);
    if (!snapped || !farEnough(snapped.at, allPlaces, 18)) continue;
    const streetName = ways[snapped.way]?.name;
    const cap = 5;
    const spots = makeCurbSpots(map, ways, snapped, cap, profile.driveSide, allSpots, stops, scale);
    const added = acceptPlace(snapped, {
      id: `park-street-${parking.length}`,
      label: streetName ? `${streetName} Street Parking` : `Street Parking ${parking.length + 1}`,
      kind: "street",
      capacity: cap,
      classes: ["parking", "loading"],
      spots,
    }, 18);
    if (added) parking.push(added);
  }

  // 2. Peripheral delivery depots on main arterial roads.
  const depots: TrafficPlace[] = [];
  const depotSeeds: Point2[] = [
    [minX + (maxX - minX) * 0.14, cz],
    [maxX - (maxX - minX) * 0.14, cz],
    [cx, minZ + (maxZ - minZ) * 0.14],
    [cx, maxZ - (maxZ - minZ) * 0.14],
    [minX + (maxX - minX) * 0.25, minZ + (maxZ - minZ) * 0.25],
    [maxX - (maxX - minX) * 0.25, maxZ - (maxZ - minZ) * 0.25],
    ...city.quarters,
    ...gridSeeds,
    ...clearFallbackSeeds,
  ];
  for (const seed of depotSeeds) {
    if (depots.length >= profile.maxDepots) break;
    const snapped = snapOn(mainIndex, seed, 60) ?? snapOn(roadIndex, seed, 120);
    if (!snapped || !farEnough(snapped.at, allPlaces, 22)) continue;
    const streetName = ways[snapped.way]?.name;
    const spots = makeCurbSpots(map, ways, snapped, 6, profile.driveSide, allSpots, stops, scale);
    const added = acceptPlace(snapped, {
      id: `depot-${depots.length}`,
      label: streetName ? `${streetName} Delivery Depot` : `Delivery Depot ${depots.length + 1}`,
      kind: "depot",
      capacity: Math.max(8, profile.vanCount),
      classes: ["depot", "loading"],
      spots,
    }, 22);
    if (added) depots.push(added);
  }

  // 3. Taxi ranks at main station, OSM taxi places, landmarks, districts and quarters (spaced from all other places).
  const taxiRanks: TrafficPlace[] = [];
  const osmTaxiSeeds: { label?: string; at: Point2 }[] = [];
  for (const b of map.buildings) {
    if (!b.hidden && b.name && TAXI_NAME.test(b.name)) osmTaxiSeeds.push({ label: b.name, at: b.centre });
  }
  const rankSeeds: { label?: string; at: Point2 }[] = [
    { label: `${city.definition.name} Station Taxi Rank`, at: city.arrival },
    ...osmTaxiSeeds,
    ...city.areas.filter((a) => a.role === "landmark" || a.role === "district" || a.role === "neighbourhood").map((a) => ({ label: `${a.name} Taxi Rank`, at: a.at })),
    ...city.quarters.map((at, i) => ({ label: `${city.definition.name} Quarter ${i + 1} Taxi Rank`, at })),
    ...societyAnchorPoints.map((at, i) => ({ label: `${city.definition.name} Taxi Stand ${i + 1}`, at })),
    ...gridSeeds.map((at, i) => ({ label: `${city.definition.name} Central Taxi Rank ${i + 1}`, at })),
    ...clearFallbackSeeds.map((at, i) => ({ label: `${city.definition.name} Avenue Taxi Rank ${i + 1}`, at })),
  ];
  for (const seed of rankSeeds) {
    if (taxiRanks.length >= profile.maxTaxiRanks) break;
    if (!farEnough(seed.at, allPlaces, CROSS_CATEGORY_GAP)) continue;
    const snapped = snapOn(roadIndex, seed.at, 40);
    if (!snapped || !farEnough(snapped.at, allPlaces, CROSS_CATEGORY_GAP)) continue;
    const cap = Math.max(6, Math.ceil((profile.taxiCount / profile.maxTaxiRanks) * 1.6));
    const spots = makeCurbSpots(map, ways, snapped, Math.min(cap, 6), profile.driveSide, allSpots, stops, scale);
    const added = acceptPlace(snapped, {
      id: `taxi-rank-${taxiRanks.length}`,
      label: seed.label ?? `Taxi Rank ${taxiRanks.length + 1}`,
      kind: "taxi_rank",
      capacity: cap,
      classes: ["taxi_rank"],
      spots,
    }, CROSS_CATEGORY_GAP);
    if (added) taxiRanks.push(added);
  }

  return { parking, depots, taxiRanks };
}
