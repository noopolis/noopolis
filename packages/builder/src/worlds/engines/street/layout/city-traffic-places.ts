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

/** Returns true when the segment from `(ax, az)` to `(bx, bz)` clears every drawn building polygon in `map`. */
export function segmentClearOfBuildings(
  map: CityMap,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  stepUnits = 1.2,
): boolean {
  const len = Math.hypot(bx - ax, bz - az);
  const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
  const candidates = map.buildingsNear(mx, mz, len * 0.5 + 1.0);
  if (!candidates.length) return true;
  const segMinX = ax < bx ? ax : bx, segMaxX = ax > bx ? ax : bx;
  const segMinZ = az < bz ? az : bz, segMaxZ = az > bz ? az : bz;
  const solids = [];
  for (const b of candidates) {
    if (b.hidden || b.outline) continue;
    const outer = b.rings[0];
    if (!outer || outer.length < 3) continue;
    let bMinX = Infinity, bMaxX = -Infinity, bMinZ = Infinity, bMaxZ = -Infinity;
    for (let k = 0; k < outer.length; k++) {
      const p = outer[k]!;
      if (p[0] < bMinX) bMinX = p[0];
      if (p[0] > bMaxX) bMaxX = p[0];
      if (p[1] < bMinZ) bMinZ = p[1];
      if (p[1] > bMaxZ) bMaxZ = p[1];
    }
    if (bMaxX < segMinX || bMinX > segMaxX || bMaxZ < segMinZ || bMinZ > segMaxZ) continue;
    solids.push({ b, bMinX, bMaxX, bMinZ, bMaxZ });
  }
  if (!solids.length) return true;
  const steps = Math.max(2, Math.ceil(len / stepUnits));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = ax + (bx - ax) * t;
    const z = az + (bz - az) * t;
    for (const s of solids) {
      if (x < s.bMinX || x > s.bMaxX || z < s.bMinZ || z > s.bMaxZ) continue;
      if (!insideRing([x, z], s.b.rings[0]!)) continue;
      let inHole = false;
      for (let h = 1; h < s.b.rings.length; h++) {
        if (insideRing([x, z], s.b.rings[h]!)) { inHole = true; break; }
      }
      if (!inHole) return false;
    }
  }
  return true;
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

const spotFarEnough = (x: number, z: number, existing: readonly [number, number][], minGap: number): boolean => {
  const min2 = minGap * minGap;
  for (const [ex, ez] of existing) {
    const dx = x - ex, dz = z - ez;
    if (dx * dx + dz * dz < min2) return false;
  }
  return true;
};

function makeCurbSpots(
  map: CityMap,
  center: Point2,
  heading: number,
  count: number,
  driveSide: DriveSide,
  usedSpots: readonly [number, number][],
  spread = 2.2,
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
      if (!spotClearOfBuildings(map, sx, sz, heading)) continue;
      if (!spotFarEnough(sx, sz, usedSpots, 2.6)) continue;
      if (out.some((p) => Math.hypot(p[0] - sx, p[2] - sz) < 2.0)) continue;
      out.push([sx, ROAD_Y, sz, round3(heading)]);
      break;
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
  usedSpots: readonly [number, number][],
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
      const along = (col - (cols - 1) / 2) * 2.2;
      const across = (row + 0.75) * 1.35 * flip;
      const sx = round3(orig[0] + dx * along + nx * across);
      const sz = round3(orig[1] + dz * along + nz * across);
      if (lotRing && !insideRing([sx, sz], lotRing)) continue;
      if (!spotClearOfBuildings(map, sx, sz, heading)) continue;
      if (!spotFarEnough(sx, sz, usedSpots, 2.6)) continue;
      if (out.some((p) => Math.hypot(p[0] - sx, p[2] - sz) < 2.0)) continue;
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
  if (!out.length) return makeCurbSpots(map, center, heading, visible, driveSide, usedSpots, 2.2, 0.72);
  return out;
}

interface SnappedCandidate {
  readonly way: number;
  readonly segment: number;
  readonly t: number;
  readonly at: Point2;
  readonly heading: number;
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
  const allPlaces: TrafficPlace[] = [];
  const allSpots: [number, number][] = [];
  const CROSS_CATEGORY_GAP = 15;

  const snapOn = (index: WayIndex, target: Point2, maxDist: number): SnappedCandidate | null => {
    const hit = index.nearest(target);
    if (!hit || hit.distance > maxDist) return null;
    const pts = ways[hit.way]!.points;
    const a = pts[hit.segment]!, b = pts[hit.segment + 1]!;
    const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const step = 0.8 / segLen;
    let t = hit.t, at: Point2 = [round3(hit.at[0]), round3(hit.at[1])];
    for (let i = 1; (usedCoords.has(ptKey(at)) || pointInBuilding(map, at[0], at[1])) && i < 12; i++) {
      t = Math.min(0.96, Math.max(0.04, hit.t + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * step));
      at = [round3(a[0] + (b[0] - a[0]) * t), round3(a[1] + (b[1] - a[1]) * t)];
    }
    if (pointInBuilding(map, at[0], at[1])) return null;
    return { way: hit.way, segment: hit.segment, t, at, heading: segHeading(ways, hit.way, hit.segment) };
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

  // 1. Garages, surface parking lots, and district street parking bays.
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
    const spots = makeLotSpots(map, snapped.at, snapped.heading, cap, profile.driveSide, allSpots);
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
    const spots = makeLotSpots(map, snapped.at, snapped.heading, cap, profile.driveSide, allSpots, c.rings[0]);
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

  const districtSeeds: Point2[] = [
    ...city.areas.filter((a) => a.role === "district" || a.role === "neighbourhood").map((a) => a.at),
    ...societyAnchorPoints,
  ];
  for (const seed of districtSeeds) {
    if (parking.length >= profile.maxParkingPlaces) break;
    if (!farEnough(seed, allPlaces, 18)) continue;
    const snapped = snapOn(roadIndex, seed, 16);
    if (!snapped || !farEnough(snapped.at, allPlaces, 18)) continue;
    const streetName = ways[snapped.way]?.name;
    const cap = 5;
    const spots = makeCurbSpots(map, snapped.at, snapped.heading, cap, profile.driveSide, allSpots);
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
    const snapped = snapOn(mainIndex, seed, 45) ?? snapOn(roadIndex, seed, 80);
    if (!snapped || !farEnough(snapped.at, allPlaces, 22)) continue;
    const streetName = ways[snapped.way]?.name;
    const spots = makeLotSpots(map, snapped.at, snapped.heading, 6, profile.driveSide, allSpots);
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
    ...city.areas.filter((a) => a.role === "landmark" || a.role === "district").map((a) => ({ label: `${a.name} Taxi Rank`, at: a.at })),
    ...city.quarters.map((at, i) => ({ label: `${city.definition.name} Quarter ${i + 1} Taxi Rank`, at })),
  ];
  for (const seed of rankSeeds) {
    if (taxiRanks.length >= profile.maxTaxiRanks) break;
    if (!farEnough(seed.at, allPlaces, CROSS_CATEGORY_GAP)) continue;
    const snapped = snapOn(roadIndex, seed.at, 22);
    if (!snapped || !farEnough(snapped.at, allPlaces, CROSS_CATEGORY_GAP)) continue;
    const cap = Math.max(6, Math.ceil((profile.taxiCount / profile.maxTaxiRanks) * 1.6));
    const spots = makeCurbSpots(map, snapped.at, snapped.heading, Math.min(cap, 6), profile.driveSide, allSpots, 2.1, 0.72);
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
