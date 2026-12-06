// Geometric frame, real dimensions, backdrop skip rules and elevated JR viaduct track profile
// for Tokyo Station (Marunouchi 1914 Tatsuno Kingo building, elevated JR platforms and Yaesu GranRoof).
import { inFootprint, orientedBox, ringArea } from "../../../shared/layout/footprint-geometry.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { GROUND_Y, TRACK_Y } from "./city-map-levels.ts";
import type { Point2 } from "./street-path-types.ts";

export const tsMetres = (m: number): number => m / CITY_UNIT;

// Real dimensions of Tokyo Station, converted to scene units (2.4 m/unit):
// Marunouchi red-brick building (335 m, 18.5 m main cornice, 24.3 m mansard ridge, 45.5 m twin domes),
// elevated JR viaduct (+7.2 m rail head, 1.2 m deck slab, +7.97 m platform top matching fix/berlin-rail-height),
// island canopies (+13.57 m eave), Yaesu GranRoof (234 m white tensile sail at 14.8-22.0 m) and
// GranTokyo North Tower (205 m twin to GranTokyo South Tower).
export const TS_EAVE = tsMetres(18.5);
export const TS_RIDGE = tsMetres(5.8);
export const TS_DOME_TOP = tsMetres(45.5);
export const TS_VIADUCT_Y = tsMetres(7.2);
export const TS_VIADUCT_THICK = tsMetres(1.2);
export const TS_PLAT_OVER_TRACK = 0.32;
export const TS_PLAT_TOP_Y = TS_VIADUCT_Y + TS_PLAT_OVER_TRACK;
export const TS_CANOPY_EAVE = TS_PLAT_TOP_Y + tsMetres(5.6);
export const TS_GRANROOF_DECK_Y = tsMetres(6.4);
export const TS_GRANROOF_SAIL_LO = tsMetres(14.8);
export const TS_GRANROOF_SAIL_HI = tsMetres(22.0);
export const TS_TOWER_TOP = tsMetres(205.0);

export const TOKYO_STATION_NAME = "東京駅丸の内駅舎";
export const GRANROOF_NAME = "グランルーフ";
export const GRANTOKYO_NORTH_NAME = "グラントウキョウノースタワー";

// Elevated JR viaduct deck bounds in the station's (s, t) frame (s: N->S along tracks, t: E->W toward Marunouchi).
export const TS_VIADUCT_S0 = -89;
export const TS_VIADUCT_S1 = 92;
export const TS_VIADUCT_T0 = -47.2;
export const TS_VIADUCT_T1 = 34.8;

export interface TokyoStationFrame {
  // Unit vector along the station from North to South (u[1] >= 0).
  u: Point2;
  // Unit vector perpendicular to the station from Yaesu (East) toward Marunouchi (West).
  v: Point2;
  // Yaw angle for CitySolids.box() aligned with (u, v): w runs along u (N-S), d runs along v (E-W).
  yaw: number;
  // Footprint extents of the Marunouchi building in (s, t).
  sMin: number;
  sMax: number;
  tMin: number;
  tMax: number;
  // Centres of the twin octagonal domes and the central Imperial Entrance pavilion along u.
  northS: number;
  southS: number;
  midS: number;
  // East (track-side) and West (plaza-side) faces of the main 3-storey Marunouchi brick spine.
  spineEast: number;
  spineWest: number;
  spineMid: number;
  domeT: number;
  domeR: number;
  toWorld(s: number, t: number): Point2;
  fromWorld(x: number, z: number): Point2;
}

const median = (vals: readonly number[], fallback: number): number => {
  if (!vals.length) return fallback;
  const sorted = [...vals].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
};

/** Derives Tokyo Station's local (s, t) architectural frame directly from its mapped Marunouchi footprint. */
export function tokyoStationFrame(b: MapBuilding): TokyoStationFrame {
  const ring = b.rings[0] ?? [];
  const ob = orientedBox(ring);
  const flip = ob.u[1] < 0;
  const u: Point2 = flip ? [-ob.u[0], -ob.u[1]] : [ob.u[0], ob.u[1]];
  const v: Point2 = [-u[1], u[0]];
  const yaw = Math.atan2(u[1], u[0]);
  const toWorld = (s: number, t: number): Point2 => [u[0] * s + v[0] * t, u[1] * s + v[1] * t];
  const fromWorld = (x: number, z: number): Point2 => [x * u[0] + z * u[1], x * v[0] + z * v[1]];

  const pts = ring.map(([x, z]) => fromWorld(x, z));
  let sMin = Infinity, sMax = -Infinity, tMin = Infinity, tMax = -Infinity;
  for (const [s, t] of pts) {
    if (s < sMin) sMin = s;
    if (s > sMax) sMax = s;
    if (t < tMin) tMin = t;
    if (t > tMax) tMax = t;
  }
  const longLen = Math.max(1, sMax - sMin);
  const shortLen = Math.max(1, tMax - tMin);
  // Locate the twin octagonal dome bulges protruding west toward Marunouchi Station Square (past the central porch).
  const bulgeThresh = tMax - shortLen * 0.16;
  const splitS = sMin + longLen * 0.45;
  const northBulge = pts.filter(([s, t]) => s < splitS && t > bulgeThresh).map(([s]) => s);
  const southBulge = pts.filter(([s, t]) => s >= splitS && t > bulgeThresh).map(([s]) => s);
  const northS = northBulge.length ? (Math.min(...northBulge) + Math.max(...northBulge)) / 2 : sMin + longLen * 0.125;
  const southS = southBulge.length ? (Math.min(...southBulge) + Math.max(...southBulge)) / 2 : sMin + longLen * 0.75;
  const midS = (northS + southS) / 2;

  // Locate the east (rear) and west (facade) walls of the main brick spine between the two domes.
  const inner = pts.filter(([s]) => s > northS + 13 && s < southS - 13);
  const tSplit = tMin + shortLen * 0.55;
  const spineEast = median(inner.filter(([, t]) => t < tSplit).map(([, t]) => t), tMax - shortLen * 0.62);
  const spineWest = median(inner.filter(([, t]) => t >= tSplit).map(([, t]) => t), tMax - shortLen * 0.34);
  const spineMid = (spineEast + spineWest) / 2;
  const domeR = Math.min((tMax - spineEast) * 0.49, tsMetres(11.6));
  const domeT = tMax - domeR * 0.94;

  return {
    u, v, yaw, sMin, sMax, tMin, tMax,
    northS, southS, midS, spineEast, spineWest, spineMid, domeT, domeR,
    toWorld, fromWorld,
  };
}

/** Finds the mapped Tokyo Station Marunouchi building, if present. */
export function findTokyoStation(map: CityMap): MapBuilding | undefined {
  return map.buildings.find((b) => b.name === TOKYO_STATION_NAME && !b.hidden && b.partOf === undefined);
}

/** World-space bounding box of the full Tokyo Station ensemble (Marunouchi Plaza through GranTokyo North Tower). */
export function tokyoStationBounds(_map: CityMap, b: MapBuilding): readonly [number, number, number, number] {
  const f = tokyoStationFrame(b);
  const corners: Point2[] = [
    f.toWorld(TS_VIADUCT_S0 - 6, -86),
    f.toWorld(TS_VIADUCT_S1 + 6, -86),
    f.toWorld(TS_VIADUCT_S0 - 6, f.spineWest + 46),
    f.toWorld(TS_VIADUCT_S1 + 6, f.spineWest + 46),
  ];
  let minX = b.box[0], maxX = b.box[1], minZ = b.box[2], maxZ = b.box[3];
  for (const [x, z] of corners) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return [minX, maxX, minZ, maxZ];
}

/**
 * Colliding OSM fragments replaced by the Tokyo Station landmark:
 * - the plain grey track-deck block immediately behind Marunouchi (Chuo Line bay),
 * - the floating grey slab between Shinkansen platforms,
 * - the flat GranRoof slab (replaced by the white tensile membrane sail canopy),
 * - the broken 5 m GranTokyo North Tower stub (replaced by its 205 m curtain-wall twin),
 * - stray tiny unnamed vent huts touching the Marunouchi facade.
 * Named neighbouring towers (JP Tower, Marunouchi Bldg, GranTokyo South Tower, etc.) are always kept.
 */
export function tokyoStationSkip(map: CityMap, b: MapBuilding): number[] {
  const f = tokyoStationFrame(b);
  const skipped = new Set<number>();
  const addWithParts = (m: MapBuilding): void => {
    skipped.add(m.index);
    for (const part of m.parts ?? []) skipped.add(part);
  };
  for (const m of map.buildings) {
    if (m.index === b.index || m.hidden || m.partOf !== undefined) continue;
    if (m.name === GRANROOF_NAME || m.name === GRANTOKYO_NORTH_NAME) {
      addWithParts(m);
      continue;
    }
    if (m.name && m.name !== TOKYO_STATION_NAME) continue;
    const [s, t] = f.fromWorld(m.centre[0], m.centre[1]);
    // Unnamed station/works structures inside the elevated JR viaduct footprint (B[4080], B[3949]).
    if (!m.shed && (m.use === "station" || m.use === "works")
      && s >= TS_VIADUCT_S0 - 4 && s <= TS_VIADUCT_S1 + 4 && t >= TS_VIADUCT_T0 && t <= f.spineEast + 1) {
      addWithParts(m);
      continue;
    }
    // Tiny unnamed vent/exit sheds sitting right against the Marunouchi facade or inside the central plaza apron.
    const area = ringArea(m.rings[0] ?? []);
    if (m.use === "works" && area < 35 && s >= f.northS - 14 && s <= f.southS + 14 && t >= f.spineWest - 1 && t <= f.spineWest + 18) {
      addWithParts(m);
      continue;
    }
    if (!m.name && inFootprint(m.centre, b.rings)) addWithParts(m);
  }
  return [...skipped];
}

const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

const cachedFrame = new WeakMap<CityMap, TokyoStationFrame | null>();

function cachedTokyoStationFrame(map: CityMap, building?: MapBuilding): TokyoStationFrame | null {
  let frame = cachedFrame.get(map);
  if (frame === undefined) {
    const b = building ?? findTokyoStation(map);
    frame = b ? tokyoStationFrame(b) : null;
    cachedFrame.set(map, frame);
  }
  return frame;
}

/** True when (x, z) lies inside Tokyo Station's own drawn elevated JR viaduct deck. */
export function tokyoStationInTrackDeck(map: CityMap, x: number, z: number, building?: MapBuilding): boolean {
  const frame = cachedTokyoStationFrame(map, building);
  if (!frame) return false;
  const [s, t] = frame.fromWorld(x, z);
  return s >= TS_VIADUCT_S0 + 1 && s <= TS_VIADUCT_S1 - 1 && t >= TS_VIADUCT_T0 + 0.5 && t <= TS_VIADUCT_T1 - 0.5;
}

/**
 * Elevated JR viaduct rail-head height through Tokyo Station: flat at +7.2 m (matching the general urban
 * viaduct model) across all elevated station tracks, ramping smoothly outside.
 */
export function tokyoStationTrackElevation(
  map: CityMap, x: number, z: number, building?: MapBuilding, baseY = TRACK_Y,
): number | undefined {
  const frame = cachedTokyoStationFrame(map, building);
  if (!frame) return undefined;
  const [s, t] = frame.fromWorld(x, z);
  const rampS = 55;
  const sLo = TS_VIADUCT_S0 - rampS, sHi = TS_VIADUCT_S1 + rampS;
  const tLo = TS_VIADUCT_T0 - 16, tHi = TS_VIADUCT_T1 + 10;
  if (s <= sLo || s >= sHi || t <= tLo || t >= tHi) return undefined;
  const kS = s < TS_VIADUCT_S0
    ? smoothstep(sLo, TS_VIADUCT_S0, s)
    : s > TS_VIADUCT_S1
      ? 1 - smoothstep(TS_VIADUCT_S1, sHi, s)
      : 1;
  const kT = t < TS_VIADUCT_T0
    ? smoothstep(tLo, TS_VIADUCT_T0, t)
    : t > TS_VIADUCT_T1
      ? 1 - smoothstep(TS_VIADUCT_T1, tHi, t)
      : 1;
  const k = kS * kT;
  return k > 0 ? baseY + Math.max(0, GROUND_Y + TS_VIADUCT_Y - baseY) * k : undefined;
}
