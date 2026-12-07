// Unified rail and viaduct elevation for scenery trains (city-map-trains.ts), baked real-city transit lines
// (city-transit-lower.ts, street-transit-world.ts) and the view's drawn viaducts, tracks, platforms and sheds.
// Pure layout geometry (no three.js, no DOM).
import { cityMap, type CityMap, type MapCover } from "./city-map-data.ts";
import { croppedMapInfo } from "./city-map-crop.ts";
import { croppedRailElevation } from "./city-transit-crop.ts";
import { WAY_BRIDGE } from "./city-map-format.ts";
import { landmarkTrackDeck, landmarkTrackElevation, mapLandmark } from "./city-map-landmarks.ts";
import { GROUND_Y, METRO_VIADUCT_Y, PLATFORM_OVER_TRACK, TRACK_Y, VIADUCT_DECK_THICK, VIADUCT_TRACK_Y } from "./city-map-levels.ts";
import { pointInRing, projectOnSegment } from "./city-map-plane.ts";
import { buildRailGraph, projectRailArc, rampTrackY } from "./city-rail-graph.ts";
import type { ResolvedTransitLine } from "./city-transit-hubs.ts";
import type { Point2 } from "./street-path-types.ts";

// Spatial cell size for rail segment lookups.
const SEG_CELL = 10;
// Subdivision spacing when indexing ramping rail segments into the spatial grid.
const RAMP_INDEX_STEP = 8;
// Sampling spacing for densifying sloped ramps without bloating flat viaducts.
const RAMP_SAMPLE_STEP = 4;
const CORRIDOR_SAMPLE_STEP = 8;
const MIN_CORRIDOR_ELEVATED_SHARE = 0.35;
// Maximum building height considered for under-viaduct arch capping (never chops towers or skyscrapers).
const MAX_ARCH_BUILDING_TOP = 10;

export interface ViaductProfile {
  /** Returns the track Y at any 2D point along the corridor. */
  heightAt(point: Point2): number;
  /** Inserts vertices along elevation ramps so linear segments follow smooth approaches. */
  densify(points: readonly Point2[]): Point2[];
}

export interface RailElevationModel {
  readonly hasElevated: boolean;
  readonly maxTrackY: number;
  isElevatedRail(railIndex: number): boolean;
  isRampRail(railIndex: number): boolean;
  isElevatedPoint(x: number, z: number, reach?: number): boolean;
  hasOtherElevatedRail(x: number, z: number, reach: number, excludeRailIndex: number): boolean;
  elevatedYAt(x: number, z: number): number;
  nearestRailY(x: number, z: number, reach?: number): number | undefined;
  trackYAt(x: number, z: number, baseY?: number): number;
  railYAt(railIndex: number, x: number, z: number): number;
  railYAtArc(railIndex: number, arc: number, x: number, z: number): number;
  platformYAt(cover: MapCover): number | undefined;
  inLandmarkDeck(x: number, z: number): boolean;
  buildingCap(buildingIndex: number): number | undefined;
}

type Seg = readonly [ax: number, az: number, bx: number, bz: number, ya: number, yb: number, isBridge: boolean, railIndex: number];

const cellKey = (cx: number, cz: number): number => (cx + 32768) * 65536 + (cz + 32768);
const modelCache = new WeakMap<CityMap, RailElevationModel>();

function addCell<T>(map: Map<number, T[]>, key: number, value: T): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

function segmentProjection(x: number, z: number, [ax, az, bx, bz]: Seg): readonly [dist: number, t: number] {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
  return [Math.hypot(x - (ax + dx * t), z - (az + dz * t)), t];
}

function buildRailElevation(map: CityMap): RailElevationModel {
  const landmarkElev = landmarkTrackElevation(map);
  const landmarkDeck = landmarkTrackDeck(map);
  const graph = buildRailGraph(map, landmarkElev, landmarkDeck);
  const { hasElevated, railIndices, flatElevated, rampRails, elevatedRails } = graph;

  const elevatedYAt = (x: number, z: number): number => {
    const lm = landmarkElev ? landmarkElev(x, z, VIADUCT_TRACK_Y) : undefined;
    return lm !== undefined && lm > VIADUCT_TRACK_Y ? lm : VIADUCT_TRACK_Y;
  };
  const withLandmark = (x: number, z: number, y: number): number => {
    const lm = landmarkElev ? landmarkElev(x, z, y) : undefined;
    return lm !== undefined && lm > y ? lm : y;
  };

  const segCells = new Map<number, Seg[]>();
  const elevSegCells = new Map<number, Seg[]>();
  let railL = Infinity, railR = -Infinity, railN = Infinity, railF = -Infinity;

  if (hasElevated) {
    const addSegment = (seg: Seg): void => {
      const [ax, az, bx, bz, ya, yb] = seg;
      const x0 = Math.min(ax, bx), x1 = Math.max(ax, bx);
      const z0 = Math.min(az, bz), z1 = Math.max(az, bz);
      const isElev = Math.max(ya, yb) > TRACK_Y + 0.02;
      if (Math.max(ya, yb) > TRACK_Y + 0.5) {
        if (x0 < railL) railL = x0; if (x1 > railR) railR = x1;
        if (z0 < railN) railN = z0; if (z1 > railF) railF = z1;
      }
      const minCx = Math.floor(x0 / SEG_CELL), maxCx = Math.floor(x1 / SEG_CELL);
      const minCz = Math.floor(z0 / SEG_CELL), maxCz = Math.floor(z1 / SEG_CELL);
      for (let cx = minCx; cx <= maxCx; cx++) {
        for (let cz = minCz; cz <= maxCz; cz++) {
          const key = cellKey(cx, cz);
          addCell(segCells, key, seg);
          if (isElev) addCell(elevSegCells, key, seg);
        }
      }
    };

    for (const ri of railIndices) {
      const r = map.rails[ri]!;
      const pts = r.points;
      const isBridge = !!(r.flags & WAY_BRIDGE);
      const ramp = rampRails.get(ri);
      if (ramp) {
        for (let k = 0; k + 1 < pts.length; k++) {
          const a = pts[k]!, b = pts[k + 1]!;
          const arc0 = ramp.cumLen[k]!, arc1 = ramp.cumLen[k + 1]!;
          const segLen = arc1 - arc0;
          const cuts = Math.max(1, Math.ceil(segLen / RAMP_INDEX_STEP));
          for (let c = 0; c < cuts; c++) {
            const t0 = c / cuts, t1 = (c + 1) / cuts;
            const ax = a[0] + (b[0] - a[0]) * t0, az = a[1] + (b[1] - a[1]) * t0;
            const bx = a[0] + (b[0] - a[0]) * t1, bz = a[1] + (b[1] - a[1]) * t1;
            const ya = rampTrackY(ramp, arc0 + segLen * t0);
            const yb = rampTrackY(ramp, arc0 + segLen * t1);
            addSegment([ax, az, bx, bz, ya, yb, isBridge, ri]);
          }
        }
      } else {
        const y = flatElevated.get(ri) ?? TRACK_Y;
        for (let k = 0; k + 1 < pts.length; k++) {
          const a = pts[k]!, b = pts[k + 1]!;
          addSegment([a[0], a[1], b[0], b[1], y, y, isBridge, ri]);
        }
      }
    }
  }

  const nearestRailY = (x: number, z: number, reach = 10): number | undefined => {
    if (!hasElevated) return undefined;
    const span = Math.ceil(reach / SEG_CELL);
    const cx = Math.floor(x / SEG_CELL), cz = Math.floor(z / SEG_CELL);
    let bestDist = reach + 1e-6;
    let bestY: number | undefined;
    for (let dx = -span; dx <= span; dx++) {
      for (let dz = -span; dz <= span; dz++) {
        const list = segCells.get(cellKey(cx + dx, cz + dz));
        if (!list) continue;
        for (const seg of list) {
          const [d, t] = segmentProjection(x, z, seg);
          if (d < bestDist) {
            bestDist = d;
            bestY = seg[4] + (seg[5] - seg[4]) * t;
          }
        }
      }
    }
    return bestY;
  };

  const isElevatedPoint = (x: number, z: number, reach = 10): boolean => {
    const y = nearestRailY(x, z, reach);
    return y !== undefined && y > TRACK_Y + 0.02;
  };

  const hasOtherElevatedRail = (x: number, z: number, reach: number, excludeRailIndex: number): boolean => {
    if (!hasElevated) return false;
    const span = Math.ceil(reach / SEG_CELL);
    const cx = Math.floor(x / SEG_CELL), cz = Math.floor(z / SEG_CELL);
    for (let dx = -span; dx <= span; dx++) {
      for (let dz = -span; dz <= span; dz++) {
        const list = elevSegCells.get(cellKey(cx + dx, cz + dz));
        if (!list) continue;
        for (const seg of list) {
          if (seg[7] === excludeRailIndex || Math.max(seg[4], seg[5]) <= TRACK_Y + 0.3) continue;
          const [d] = segmentProjection(x, z, seg);
          if (d <= reach) return true;
        }
      }
    }
    return false;
  };

  let maxTrackY = TRACK_Y;
  if (hasElevated) {
    for (const y of flatElevated.values()) if (y > maxTrackY) maxTrackY = y;
    for (const r of rampRails.values()) if (r.viaductY > maxTrackY) maxTrackY = r.viaductY;
    if (landmarkElev) {
      for (const ri of elevatedRails) {
        for (const p of map.rails[ri]!.points) {
          const y = elevatedYAt(p[0], p[1]);
          if (y > maxTrackY) maxTrackY = y;
        }
      }
    }
  }

  const minDeckCap = Math.min(VIADUCT_TRACK_Y, METRO_VIADUCT_Y) - GROUND_Y - VIADUCT_DECK_THICK - 0.02;
  const buildingCaps = new Map<number, number | undefined>();
  const buildingCap = (buildingIndex: number): number | undefined => {
    if (!hasElevated) return undefined;
    if (buildingCaps.has(buildingIndex)) return buildingCaps.get(buildingIndex);
    const bld = map.buildings[buildingIndex];
    let result: number | undefined;
    if (bld && !bld.hidden && !bld.outline && !bld.shed && bld.base < 1.5 && bld.top < MAX_ARCH_BUILDING_TOP && bld.top > minDeckCap) {
      const [bl, br, bn, bf] = bld.box;
      const ring = bld.rings[0];
      if (ring && ring.length >= 3 && br >= railL && bl <= railR && bf >= railN && bn <= railF) {
        const allowNonBridge = bld.use === "station" || bld.use === "works";
        const minCx = Math.floor(bl / SEG_CELL), maxCx = Math.floor(br / SEG_CELL);
        const minCz = Math.floor(bn / SEG_CELL), maxCz = Math.floor(bf / SEG_CELL);
        let minCap = Infinity, checkedLandmark = false, isLm = false;
        for (let cx = minCx; cx <= maxCx && !isLm; cx++) {
          for (let cz = minCz; cz <= maxCz && !isLm; cz++) {
            const list = elevSegCells.get(cellKey(cx, cz));
            if (!list) continue;
            for (const [ax, az, bx, bz, ya, yb, isBridge] of list) {
              if (Math.max(ya, yb) <= TRACK_Y + 0.5) continue;
              if (!isBridge && !allowNonBridge) continue;
              if (Math.max(ax, bx) < bl || Math.min(ax, bx) > br || Math.max(az, bz) < bn || Math.min(az, bz) > bf) continue;
              if (!checkedLandmark) { checkedLandmark = true; isLm = !!mapLandmark(map, bld); }
              if (isLm) break;
              const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
              const steps = Math.max(1, Math.ceil(len / 2));
              for (let s = 0; s <= steps; s++) {
                const t = s / steps;
                const segY = ya + (yb - ya) * t;
                if (segY <= TRACK_Y + 0.5) continue;
                const x = ax + dx * t, z = az + dz * t;
                if (x < bl || x > br || z < bn || z > bf) continue;
                if (!pointInRing([x, z], ring)) continue;
                const deckCap = withLandmark(x, z, segY) - GROUND_Y - VIADUCT_DECK_THICK - 0.02;
                if (bld.top > deckCap) {
                  const cap = Math.max(bld.base + 0.4, deckCap);
                  if (cap < minCap) minCap = cap;
                }
              }
            }
          }
        }
        if (minCap < Infinity) result = minCap;
      }
    }
    buildingCaps.set(buildingIndex, result);
    return result;
  };

  return {
    hasElevated,
    maxTrackY,
    isElevatedRail: (railIndex) => elevatedRails.has(railIndex),
    isRampRail: (railIndex) => rampRails.has(railIndex),
    isElevatedPoint,
    hasOtherElevatedRail,
    elevatedYAt,
    nearestRailY,
    trackYAt(x, z, baseY = TRACK_Y) {
      if (!hasElevated) return baseY;
      const railY = nearestRailY(x, z, 10);
      if (railY !== undefined && railY > TRACK_Y + 0.02) return withLandmark(x, z, railY);
      return withLandmark(x, z, baseY);
    },
    railYAt(railIndex, x, z) {
      const flatY = flatElevated.get(railIndex);
      if (flatY !== undefined) return withLandmark(x, z, flatY);
      const ramp = rampRails.get(railIndex);
      if (!ramp) return TRACK_Y;
      const arc = projectRailArc(map.rails[railIndex]!.points, ramp.cumLen, x, z);
      return withLandmark(x, z, rampTrackY(ramp, arc));
    },
    railYAtArc(railIndex, arc, x, z) {
      const flatY = flatElevated.get(railIndex);
      if (flatY !== undefined) return withLandmark(x, z, flatY);
      const ramp = rampRails.get(railIndex);
      if (!ramp) return TRACK_Y;
      return withLandmark(x, z, rampTrackY(ramp, arc));
    },
    platformYAt(cover) {
      if (!hasElevated) return undefined;
      const [l, r, n, f] = cover.box;
      const cx = (l + r) / 2, cz = (n + f) / 2;
      const probes: readonly Point2[] = [[cx, cz], [l, n], [r, f], [l, f], [r, n]];
      let minY = Infinity, maxY = -Infinity;
      for (const [x, z] of probes) {
        const y = nearestRailY(x, z, 5);
        if (y !== undefined) {
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
      if (maxY <= TRACK_Y + 0.5 || minY <= TRACK_Y + 0.5 || maxY - minY > 0.4) return undefined;
      return withLandmark(cx, cz, maxY) + PLATFORM_OVER_TRACK;
    },
    inLandmarkDeck: (x, z) => (landmarkDeck ? landmarkDeck(x, z) : false),
    buildingCap,
  };
}

/** Cached unified rail elevation model for a city map (pure layout geometry). */
export function cityRailElevation(map: CityMap): RailElevationModel {
  let model = modelCache.get(map);
  if (!model) {
    const crop = croppedMapInfo(map);
    modelCache.set(map, (model = crop ? croppedRailElevation(crop, cityRailElevation(crop.parentMap)) : buildRailElevation(map)));
  }
  return model;
}

function densifyByHeight(segment: readonly Point2[], heightAt: (p: Point2) => number): Point2[] {
  if (segment.length < 2) return [...segment];
  const out: Point2[] = [segment[0]!];
  for (let i = 0; i + 1 < segment.length; i++) {
    const a = segment[i]!, b = segment[i + 1]!;
    const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / RAMP_SAMPLE_STEP));
    let prevStep = 0, prevY = heightAt(a);
    const endY = heightAt(b);
    for (let s = 1; s < steps; s++) {
      const t = s / steps, mid: Point2 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      const midY = heightAt(mid), remT = (s - prevStep) / (steps - prevStep);
      if (Math.abs(midY - (prevY * (1 - remT) + endY * remT)) > 0.03) {
        out.push(mid); prevStep = s; prevY = midY;
      }
    }
    out.push(b);
  }
  return out;
}

/**
 * Computes a smooth elevation profile over a 2D rail corridor from the city's unified rail elevation model.
 * Returns undefined when the corridor runs at `baseY` everywhere.
 */
export function railElevationProfile(
  map: CityMap,
  points: readonly Point2[],
  baseY: number,
  options?: { includeLandmarks?: boolean },
): ViaductProfile | undefined {
  if (points.length < 2) return undefined;
  const model = cityRailElevation(map);
  if (!model.hasElevated) return undefined;

  let total = 0, elevHits = 0, groundHits = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i]!, b = points[i + 1]!;
    const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / CORRIDOR_SAMPLE_STEP));
    for (let s = 0; s < steps; s++) {
      const t = (s + 0.5) / steps;
      total++;
      const y = model.nearestRailY(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 10);
      if (y !== undefined && y > TRACK_Y + 0.02) elevHits++;
      else if (y !== undefined) groundHits++;
    }
  }
  if (total === 0 || elevHits / total < MIN_CORRIDOR_ELEVATED_SHARE) return undefined;

  const useLandmarks = options?.includeLandmarks !== false;
  const fullyElevated = groundHits === 0;
  const heightAt = (p: Point2): number => {
    const railY = model.nearestRailY(p[0], p[1], 10);
    if (fullyElevated) {
      const y = railY !== undefined && railY > TRACK_Y + 0.02 ? railY : VIADUCT_TRACK_Y;
      const lm = useLandmarks ? model.elevatedYAt(p[0], p[1]) : y;
      return lm > VIADUCT_TRACK_Y ? Math.max(y, lm) : y;
    }
    if (railY === undefined || railY <= TRACK_Y + 0.02) return baseY;
    if (!useLandmarks) return railY;
    const lm = model.elevatedYAt(p[0], p[1]);
    return lm > VIADUCT_TRACK_Y ? Math.max(railY, lm) : railY;
  };
  return { heightAt, densify: (segment) => densifyByHeight(segment, heightAt) };
}

/** Unified elevation profile for baked surface or mixed-layer rail/metro lines; buses, ferries and trams stay flat. */
export function viaductProfile(cityId: string, line: ResolvedTransitLine, baseY: number, undergroundY?: number): ViaductProfile | undefined {
  if (line.underground || (line.mode !== "train" && line.mode !== "subway") || line.points.length < 2) return undefined;
  const map = cityMap(cityId), layers = line.layers;
  if (layers?.length && undergroundY !== undefined && layers.some((l) => l < 0)) {
    const model = cityRailElevation(map), pts = line.points;
    const heightAt = (p: Point2): number => {
      let bestD = Infinity, bestLayer = 0;
      for (let i = 0; i + 1 < pts.length; i++) {
        const hit = projectOnSegment(p, pts[i]!, pts[i + 1]!);
        const layer = layers[Math.min(i + 1, layers.length - 1)] ?? 0;
        if (hit.distance < bestD - 0.05 || (Math.abs(hit.distance - bestD) <= 0.05 && layer >= 0 && bestLayer < 0)) {
          bestD = hit.distance; bestLayer = layer;
        }
      }
      if (bestLayer < 0) return undergroundY;
      const railY = model.nearestRailY(p[0], p[1], 10);
      return railY !== undefined && railY > TRACK_Y + 0.02 ? railY : baseY;
    };
    return { heightAt, densify: (segment) => densifyByHeight(segment, heightAt) };
  }
  return railElevationProfile(map, line.points, baseY, { includeLandmarks: true });
}

// Kept exported for spatial queries in callers/tests that project onto rail segments.
export { projectOnSegment };
