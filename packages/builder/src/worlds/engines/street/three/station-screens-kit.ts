// Shared placement, track-clearance, day/night calibration and caching helpers
// for city-authentic station screens, clocks and platform signs.
import {
  cityMesh, finishTintedMesh, materialRgb, selfLit,
  type CityMesh, type TrafficInstance,
} from "../../../shared/three/index.ts";
import { inFootprint, pointInRing } from "../../../shared/layout/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { shedFrames } from "../layout/city-map-sheds.ts";
import { cityStreetscape } from "../layout/city-streetscape.ts";
import {
  TOKYO_STATION_NAME, TS_CANOPY_EAVE, TS_VIADUCT_S0, TS_VIADUCT_S1, TS_VIADUCT_T0, TS_VIADUCT_T1, tokyoStationFrame,
} from "../layout/tokyo-landmark-station-frame.ts";
import type { LiveTransitVehicle, PlatformDepartureSpec, ServiceCircuit } from "../layout/station-departures.ts";
import type { SceneryTrain } from "../layout/street-router-types.ts";
import { insideParisBirHakeimCanopy } from "./station-place-paris.ts";

export {
  addBirdSpikes, addGlassReflection, addPlatformPosts, addPowerCable, addRecessedBezel, addTwinHangers,
  bevelBox, drawAnalogClockFace, drawFaceDisc, drawFaceRect, drawFaceRing,
  formatDepartureClockTime, roundPole, simClockParts,
  type AnalogClockStyle, type SimClockParts,
} from "./station-screens-clocks.ts";

export type Vec3 = readonly [number, number, number];
export const BOARD_INK = materialRgb("#808080");

export interface StationScreenContext {
  readonly cityId: string;
  readonly map: CityMap;
  readonly services: Readonly<Record<string, ServiceCircuit>> | undefined;
  readonly vehicles: readonly LiveTransitVehicle[];
  readonly scenery: readonly SceneryTrain[];
  readonly renderTick: number;
  readonly tickSeconds: number;
  /** Exact simulation time of day in seconds [0, 86400). */
  readonly simSecondsOfDay: number;
}

export interface ScreenPlacementRecord {
  readonly id: string;
  readonly cityId: string;
  readonly kind: "screen" | "clock" | "sign" | "prop";
  readonly at: Vec3;
  readonly heading: number;
  readonly widthMetres: number;
  readonly heightMetres: number;
  readonly textHeightMetres?: number | undefined;
  readonly surface: "platform" | "portal" | "underground" | "tram-stop";
  /** World-space [x, z] positions of poles or hangers checked against tracks. */
  readonly postPoints: readonly (readonly [number, number])[];
  /** How this board is supported: hanging into a live overhead roof, or anchored on ground/platform posts. */
  readonly mountMode?: "ceiling" | "ground" | "portal" | "pole" | undefined;
  /** Platform or ground deck Y in world units where ground posts anchor. */
  readonly deckY?: number | undefined;
  /** Exact height in metres from `deckY` up to the live overhead roof when `mountMode === "ceiling"`. */
  readonly roofHeightAboveDeckM?: number | undefined;
  /** Whose departures a live board shows. */
  readonly departures?: PlatformDepartureSpec | undefined;
  /** All display text labels rendered on this sign/board (for width-fit verification). */
  readonly signTexts?: readonly { readonly text: string; readonly maxWidthM: number; readonly heightM: number }[] | undefined;
}

/** Nearest horizontal distance in metres from a map [x, z] point to any rail segment. */
export function nearestRailGapMetres(
  map: CityMap,
  pt: readonly [number, number],
  includeTram = false,
): number {
  let best = Infinity;
  for (const rail of map.rails) {
    if (!includeTram && rail.kind === "tram") continue;
    const pts = rail.points;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i]!, b = pts[i + 1]!;
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const lenSq = dx * dx + dz * dz;
      const t = lenSq > 1e-8 ? Math.max(0, Math.min(1, ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dz) / lenSq)) : 0;
      const d = Math.hypot(pt[0] - (a[0] + t * dx), pt[1] - (a[1] + t * dz));
      if (d < best) best = d;
    }
  }
  return best * CITY_UNIT;
}

/** True when a map point falls inside any solid (non-shed) building footprint. */
export function insideSolidBuilding(map: CityMap, pt: readonly [number, number]): boolean {
  for (const b of map.buildings) {
    if (b.hidden || b.shed) continue;
    if (pt[0] < b.box[0] || pt[0] > b.box[1] || pt[1] < b.box[2] || pt[1] > b.box[3]) continue;
    if (inFootprint([pt[0], pt[1]], b.rings)) return true;
  }
  return false;
}

/** Minimum horizontal distance in metres from a point inside `ring` to any polygon edge of `ring`. */
export function platformEdgeGapMetres(
  ring: readonly [number, number][],
  pt: readonly [number, number],
): number {
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const lenSq = dx * dx + dz * dz;
    const t = lenSq > 1e-8 ? Math.max(0, Math.min(1, ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dz) / lenSq)) : 0;
    const d = Math.hypot(pt[0] - (a[0] + t * dx), pt[1] - (a[1] + t * dz));
    if (d < best) best = d;
  }
  return best * CITY_UNIT;
}

/**
 * Returns the exact vertical clearance in metres from `platY` up to a live overhead station roof
 * directly above `pt` (train shed vault or Tokyo butterfly canopy), or `undefined` under open sky.
 */
export function liveRoofHeightAbove(
  map: CityMap,
  pt: readonly [number, number],
  platY: number,
): number | undefined {
  const butterfly = cityStreetscape(map.city)?.shedStyle === "butterfly";
  let bestH: number | undefined;
  for (const shed of shedFrames(map)) {
    if (!inFootprint([pt[0], pt[1]], shed.building.rings)) continue;
    let roofY = shed.eave;
    if (!butterfly) {
      const s = ((pt[0] * shed.v[0] + pt[1] * shed.v[1]) - shed.mid) / Math.max(1e-4, shed.half);
      if (Math.abs(s) > 1.02) continue;
      const clamped = Math.min(1, Math.abs(s));
      roofY = shed.eave + (shed.crown - shed.eave) * Math.sqrt(Math.max(0, 1 - clamped * clamped));
    }
    const hM = (roofY - platY) * CITY_UNIT;
    if (hM >= 4.2 && hM <= 24.0 && (bestH === undefined || hM < bestH)) bestH = hM;
  }
  if (bestH === undefined && map.city === "tokyo") {
    const bldg = map.buildings.find((b) => b.name === TOKYO_STATION_NAME);
    if (bldg) {
      const f = tokyoStationFrame(bldg);
      const [ps, ptCoord] = f.fromWorld(pt[0], pt[1]);
      if (ps >= TS_VIADUCT_S0 + 1 && ps <= TS_VIADUCT_S1 - 1 && ptCoord >= TS_VIADUCT_T0 && ptCoord <= TS_VIADUCT_T1) {
        const hM = (GROUND_Y + TS_CANOPY_EAVE - platY) * CITY_UNIT;
        if (hM >= 4.0) bestH = hM;
      }
    }
  }
  if (bestH === undefined && map.city === "paris" && insideParisBirHakeimCanopy(map, pt[0], pt[1])) {
    bestH = 4.65;
  }
  return bestH;
}

/** Computes twin post points along a heading axis and checks ring membership, track clearance and edge setback. */
export function safePlatformSpot(
  map: CityMap,
  ring: readonly [number, number][],
  center: readonly [number, number],
  heading: number,
  halfSpanM: number,
  minTrackGapM = 2.2,
  minEdgeGapM = 0,
): readonly (readonly [number, number])[] | undefined {
  if (!pointInRing([center[0], center[1]], ring)) return undefined;
  const off = halfSpanM / CITY_UNIT;
  const ax = Math.cos(heading), az = Math.sin(heading);
  const posts: readonly (readonly [number, number])[] = halfSpanM > 0
    ? [[center[0] + ax * off, center[1] + az * off], [center[0] - ax * off, center[1] - az * off]]
    : [center];
  return posts.every((pt) =>
    pointInRing([pt[0], pt[1]], ring)
    && nearestRailGapMetres(map, pt) >= minTrackGapM
    && platformEdgeGapMetres(ring, pt) >= minEdgeGapM,
  ) ? posts : undefined;
}

/** Resolves a safe ground-post half-span >= 0.34 m that stays >= 1.0 m from the platform edge and >= 2.2 m from rails. */
export function resolveGroundPostSpot(
  map: CityMap,
  ring: readonly [number, number][],
  center: readonly [number, number],
  heading: number,
  preferredHalfSpanM: number,
  minTrackGapM = 2.2,
  minEdgeGapM = 1.0,
): { readonly halfSpanM: number; readonly posts: readonly (readonly [number, number])[] } | undefined {
  for (const span of [preferredHalfSpanM, Math.min(preferredHalfSpanM, 0.72), 0.48, 0.34]) {
    if (span <= 0) continue;
    const posts = safePlatformSpot(map, ring, center, heading, span, minTrackGapM, minEdgeGapM);
    if (posts) return { halfSpanM: span, posts };
  }
  return undefined;
}

/**
 * Calibrates self-lit vertices (paired with roomLight: 4 on lit boards) so screens
 * emit consistent, photo-matched brightness day and night while dark LED faces stay black.
 */
export function calibrateBoardMesh(mesh: CityMesh, radius: number, midBoost = 1.18, brightCap = 1.24): CityMesh {
  finishTintedMesh(mesh, radius);
  const v = mesh.vertices;
  for (let i = 0; i < v.length; i += 6) {
    const bEnc = v[i + 5]!;
    if (bEnc >= -2.5) continue;
    const r = v[i + 3]!, g = v[i + 4]!, b = -3 - bEnc;
    const peak = Math.max(r, g, b);
    const scale = peak <= 0.22
      ? 1.0
      : peak > 0.72
        ? Math.min(brightCap / Math.max(peak, 1e-4), 1.26)
        : Math.min(midBoost, brightCap / Math.max(peak, 1e-4));
    v[i + 3] = r * scale;
    v[i + 4] = g * scale;
    v[i + 5] = -3 - b * scale;
  }
  return mesh;
}

const screenCaches = new Set<(keep?: ReadonlySet<CityMesh>) => void>();

/** Drop old readouts without discarding the meshes that the next clock update can reuse. */
export function retainStationScreens(boards: readonly TrafficInstance[]): void {
  const keep = new Set(boards.map(board => board.mesh));
  for (const prune of screenCaches) prune(keep);
}

/** Clears all dynamic station screen mesh caches when leaving or switching cities. */
export function clearStationScreenCaches(): void {
  for (const clear of screenCaches) clear();
}

/** Readout-keyed bounded LRU mesh cache that clears on city switch so stale ticks never accumulate across cities. */
export function createScreenCache(maxEntries = 32) {
  const cap = Math.max(8, Math.min(maxEntries, 32));
  const map = new Map<string, CityMesh>();
  let builds = 0;
  const clear = (): void => { map.clear(); builds = 0; };
  screenCaches.add(keep => {
    if (!keep) return clear();
    for (const [key, mesh] of map) if (!keep.has(mesh)) map.delete(key);
  });
  return {
    getOrBuild(key: string, build: () => CityMesh): CityMesh {
      const hit = map.get(key);
      if (hit) {
        map.delete(key);
        map.set(key, hit);
        return hit;
      }
      const mesh = build();
      if (map.size >= cap) {
        const oldest = map.keys().next().value;
        if (oldest !== undefined) map.delete(oldest);
      }
      map.set(key, mesh);
      builds++;
      return mesh;
    },
    size: () => map.size,
    builds: () => builds,
    clear,
  };
}

/** Wraps a local-metres CityMesh into a world-space TrafficInstance (roomLight: 4 keeps lit screens bright by day). */
export function toBoardInstance(id: string, at: Vec3, heading: number, mesh: CityMesh, lit = true): TrafficInstance {
  return {
    id, mode: "boat", model: "boat", at: [...at],
    heading, turn: [Math.cos(heading), Math.sin(heading)],
    scale: 1 / CITY_UNIT, step: 0, ink: BOARD_INK, mesh,
    ...(lit ? { roomLight: 4 } : {}),
  };
}

export { cityMesh, selfLit };
