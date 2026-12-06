// Unified rail and viaduct elevation for scenery trains (city-map-trains.ts), baked real-city transit lines
// (city-transit-lower.ts, street-transit-world.ts) and the view's drawn viaducts, tracks, platforms and sheds.
// Pure layout geometry (no three.js, no DOM).
import { cityMap, type CityMap, type MapCover } from "./city-map-data.ts";
import { WAY_BRIDGE, WAY_SIDING, WAY_TUNNEL } from "./city-map-format.ts";
import { landmarkTrackDeck, landmarkTrackElevation, mapLandmark } from "./city-map-landmarks.ts";
import { GROUND_Y, PLATFORM_OVER_TRACK, TRACK_Y, VIADUCT_DECK_THICK, VIADUCT_TRACK_Y } from "./city-map-levels.ts";
import { pointInRing, projectOnSegment } from "./city-map-plane.ts";
import type { ResolvedTransitLine } from "./city-transit-hubs.ts";
import type { Point2 } from "./street-path-types.ts";

// Endpoint merge distance when grouping surface rail ways into connected corridors.
const CONNECT_DIST = 3;
// Minimum non-siding rail length and bridge fraction for a connected rail system to form an elevated viaduct.
const MIN_VIADUCT_LEN = 200;
const MIN_BRIDGE_SHARE = 0.5;
// Maximum distance from an elevated viaduct system for a short bridge spur to join it.
const SPUR_REACH = 12;
// Spatial cell size for elevated rail segment lookups.
const SEG_CELL = 10;
// Sampling spacing for densifying sloped ramps (e.g. Hauptbahnhof approach) without bloating flat viaducts.
const RAMP_SAMPLE_STEP = 4;
const CORRIDOR_SAMPLE_STEP = 8;
const MIN_CORRIDOR_ELEVATED_SHARE = 0.35;
// Maximum building height considered for under-viaduct arch capping (never chops towers or skyscrapers).
const MAX_ARCH_BUILDING_TOP = 10;

export interface ViaductProfile {
  /** Returns the elevated track Y at any 2D point along the corridor. */
  heightAt(point: Point2): number;
  /** Inserts vertices along elevation ramps so linear segments follow smooth station approaches. */
  densify(points: readonly Point2[]): Point2[];
}

export interface RailElevationModel {
  readonly hasElevated: boolean;
  readonly maxTrackY: number;
  isElevatedRail(railIndex: number): boolean;
  isElevatedPoint(x: number, z: number, reach?: number): boolean;
  hasOtherElevatedRail(x: number, z: number, reach: number, excludeRailIndex: number): boolean;
  elevatedYAt(x: number, z: number): number;
  trackYAt(x: number, z: number, baseY?: number): number;
  railYAt(railIndex: number, x: number, z: number): number;
  platformYAt(cover: MapCover): number | undefined;
  inLandmarkDeck(x: number, z: number): boolean;
  buildingCap(buildingIndex: number): number | undefined;
}

type Seg = readonly [ax: number, az: number, bx: number, bz: number, isBridge: boolean, railIndex: number];

const cellKey = (cx: number, cz: number): number => (cx + 32768) * 65536 + (cz + 32768);
const modelCache = new WeakMap<CityMap, RailElevationModel>();

function addCell<T>(map: Map<number, T[]>, key: number, value: T): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

function segmentDistance(x: number, z: number, [ax, az, bx, bz]: Seg): number {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
  return Math.hypot(x - (ax + dx * t), z - (az + dz * t));
}

function buildRailElevation(map: CityMap): RailElevationModel {
  const landmarkElev = landmarkTrackElevation(map);
  const landmarkDeck = landmarkTrackDeck(map);

  // Collect surface heavy-rail ways with their indices in map.rails.
  const railIndices: number[] = [];
  for (let i = 0; i < map.rails.length; i++) {
    const r = map.rails[i]!;
    if (r.kind === "rail" && !(r.flags & WAY_TUNNEL) && r.points.length >= 2) railIndices.push(i);
  }

  // Group surface rails into connected components by endpoint proximity.
  const count = railIndices.length;
  const parent = new Int32Array(count);
  for (let i = 0; i < count; i++) parent[i] = i;
  const find = (x: number): number => {
    while (parent[x] !== x) { parent[x] = parent[parent[x]!]!; x = parent[x]!; }
    return x;
  };
  const unite = (a: number, b: number): void => {
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };

  const endGrid = new Map<number, [Point2, number][]>();
  const registerEnd = (p: Point2, localIdx: number): void => {
    const cx = Math.floor(p[0] / CONNECT_DIST), cz = Math.floor(p[1] / CONNECT_DIST);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        for (const [q, other] of endGrid.get(cellKey(cx + dx, cz + dz)) ?? []) {
          if (Math.hypot(p[0] - q[0], p[1] - q[1]) <= CONNECT_DIST) unite(localIdx, other);
        }
      }
    }
    addCell(endGrid, cellKey(cx, cz), [p, localIdx]);
  };
  for (let i = 0; i < count; i++) {
    const pts = map.rails[railIndices[i]!]!.points;
    registerEnd(pts[0]!, i);
    registerEnd(pts[pts.length - 1]!, i);
  }

  interface CompStats {
    nonSidingLen: number;
    nonSidingBridgeLen: number;
    hasLandmark: boolean;
  }
  const stats = new Map<number, CompStats>();
  for (let i = 0; i < count; i++) {
    const r = map.rails[railIndices[i]!]!;
    const root = find(i);
    let st = stats.get(root);
    if (!st) stats.set(root, (st = { nonSidingLen: 0, nonSidingBridgeLen: 0, hasLandmark: false }));
    let len = 0;
    for (let k = 1; k < r.points.length; k++) {
      len += Math.hypot(r.points[k]![0] - r.points[k - 1]![0], r.points[k]![1] - r.points[k - 1]![1]);
    }
    if (!(r.flags & WAY_SIDING)) {
      st.nonSidingLen += len;
      if (r.flags & WAY_BRIDGE) st.nonSidingBridgeLen += len;
    }
    if (landmarkElev && !st.hasLandmark) {
      for (const p of r.points) {
        if ((landmarkElev(p[0], p[1], TRACK_Y) ?? TRACK_Y) > TRACK_Y + 0.5) { st.hasLandmark = true; break; }
      }
    }
  }

  const elevatedRoots = new Set<number>();
  for (const [root, st] of stats) {
    if (st.hasLandmark || (st.nonSidingLen >= MIN_VIADUCT_LEN && st.nonSidingBridgeLen / st.nonSidingLen >= MIN_BRIDGE_SHARE)) {
      elevatedRoots.add(root);
    }
  }

  const elevatedRails = new Set<number>();
  for (let i = 0; i < count; i++) {
    if (elevatedRoots.has(find(i))) elevatedRails.add(railIndices[i]!);
  }

  const segCells = new Map<number, Seg[]>();
  let railL = Infinity, railR = -Infinity, railN = Infinity, railF = -Infinity;
  const indexRail = (railIndex: number): void => {
    const r = map.rails[railIndex]!;
    const pts = r.points;
    const isBridge = !!(r.flags & WAY_BRIDGE);
    for (let k = 0; k + 1 < pts.length; k++) {
      const a = pts[k]!, b = pts[k + 1]!;
      const seg: Seg = [a[0], a[1], b[0], b[1], isBridge, railIndex];
      const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]);
      const z0 = Math.min(a[1], b[1]), z1 = Math.max(a[1], b[1]);
      if (x0 < railL) railL = x0;
      if (x1 > railR) railR = x1;
      if (z0 < railN) railN = z0;
      if (z1 > railF) railF = z1;
      const minCx = Math.floor(x0 / SEG_CELL), maxCx = Math.floor(x1 / SEG_CELL);
      const minCz = Math.floor(z0 / SEG_CELL), maxCz = Math.floor(z1 / SEG_CELL);
      for (let cx = minCx; cx <= maxCx; cx++) {
        for (let cz = minCz; cz <= maxCz; cz++) addCell(segCells, cellKey(cx, cz), seg);
      }
    }
  };
  for (const ri of elevatedRails) indexRail(ri);

  const isElevatedPoint = (x: number, z: number, reach = 10): boolean => {
    if (!elevatedRails.size) return false;
    const span = Math.ceil(reach / SEG_CELL);
    const cx = Math.floor(x / SEG_CELL), cz = Math.floor(z / SEG_CELL);
    for (let dx = -span; dx <= span; dx++) {
      for (let dz = -span; dz <= span; dz++) {
        const list = segCells.get(cellKey(cx + dx, cz + dz));
        if (!list) continue;
        for (const seg of list) {
          if (segmentDistance(x, z, seg) <= reach) return true;
        }
      }
    }
    return false;
  };

  const hasOtherElevatedRail = (x: number, z: number, reach: number, excludeRailIndex: number): boolean => {
    if (!elevatedRails.size) return false;
    const span = Math.ceil(reach / SEG_CELL);
    const cx = Math.floor(x / SEG_CELL), cz = Math.floor(z / SEG_CELL);
    for (let dx = -span; dx <= span; dx++) {
      for (let dz = -span; dz <= span; dz++) {
        const list = segCells.get(cellKey(cx + dx, cz + dz));
        if (!list) continue;
        for (const seg of list) {
          if (seg[5] !== excludeRailIndex && segmentDistance(x, z, seg) <= reach) return true;
        }
      }
    }
    return false;
  };

  // Absorb short disconnected WAY_BRIDGE spurs sitting directly beside an elevated viaduct.
  if (elevatedRails.size) {
    for (const ri of railIndices) {
      if (elevatedRails.has(ri)) continue;
      const r = map.rails[ri]!;
      if (!(r.flags & WAY_BRIDGE)) continue;
      const mid = r.points[Math.floor(r.points.length / 2)]!;
      if (isElevatedPoint(mid[0], mid[1], SPUR_REACH)) {
        elevatedRails.add(ri);
        indexRail(ri);
      }
    }
  }

  const hasElevated = elevatedRails.size > 0;
  const elevatedYAt = (x: number, z: number): number => {
    const lm = landmarkElev ? landmarkElev(x, z, VIADUCT_TRACK_Y) : undefined;
    return lm !== undefined && lm > VIADUCT_TRACK_Y ? lm : VIADUCT_TRACK_Y;
  };

  let maxTrackY = TRACK_Y;
  if (hasElevated) {
    maxTrackY = VIADUCT_TRACK_Y;
    if (landmarkElev) {
      for (const ri of elevatedRails) {
        for (const p of map.rails[ri]!.points) {
          const y = elevatedYAt(p[0], p[1]);
          if (y > maxTrackY) maxTrackY = y;
        }
      }
    }
  }

  const minDeckCap = VIADUCT_TRACK_Y - GROUND_Y - VIADUCT_DECK_THICK - 0.02;
  const buildingCaps = new Map<number, number | undefined>();
  const buildingCap = (buildingIndex: number): number | undefined => {
    if (!hasElevated) return undefined;
    if (buildingCaps.has(buildingIndex)) return buildingCaps.get(buildingIndex);
    const bld = map.buildings[buildingIndex];
    let result: number | undefined;
    if (
      bld &&
      !bld.hidden &&
      !bld.outline &&
      !bld.shed &&
      bld.base < 1.5 &&
      bld.top < MAX_ARCH_BUILDING_TOP &&
      bld.top > minDeckCap
    ) {
      const [bl, br, bn, bf] = bld.box;
      const ring = bld.rings[0];
      if (ring && ring.length >= 3 && br >= railL && bl <= railR && bf >= railN && bn <= railF) {
        const allowNonBridge = bld.use === "station" || bld.use === "works";
        const minCx = Math.floor(bl / SEG_CELL), maxCx = Math.floor(br / SEG_CELL);
        const minCz = Math.floor(bn / SEG_CELL), maxCz = Math.floor(bf / SEG_CELL);
        let minCap = Infinity, checkedLandmark = false, isLm = false;
        for (let cx = minCx; cx <= maxCx && !isLm; cx++) {
          for (let cz = minCz; cz <= maxCz && !isLm; cz++) {
            const list = segCells.get(cellKey(cx, cz));
            if (!list) continue;
            for (const [ax, az, bx, bz, isBridge] of list) {
              if (!isBridge && !allowNonBridge) continue;
              if (Math.max(ax, bx) < bl || Math.min(ax, bx) > br || Math.max(az, bz) < bn || Math.min(az, bz) > bf) continue;
              if (!checkedLandmark) { checkedLandmark = true; isLm = !!mapLandmark(map, bld); }
              if (isLm) break;
              const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
              const steps = Math.max(1, Math.ceil(len / 2));
              for (let s = 0; s <= steps; s++) {
                const t = s / steps;
                const x = ax + dx * t, z = az + dz * t;
                if (x < bl || x > br || z < bn || z > bf) continue;
                if (!pointInRing([x, z], ring)) continue;
                const deckCap = elevatedYAt(x, z) - GROUND_Y - VIADUCT_DECK_THICK - 0.02;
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
    isElevatedPoint,
    hasOtherElevatedRail,
    elevatedYAt,
    trackYAt(x, z, baseY = TRACK_Y) {
      if (!hasElevated) return baseY;
      if (isElevatedPoint(x, z, 10)) return elevatedYAt(x, z);
      const lm = landmarkElev ? landmarkElev(x, z, baseY) : undefined;
      return lm !== undefined && lm > baseY ? lm : baseY;
    },
    railYAt(railIndex, x, z) {
      return elevatedRails.has(railIndex) ? elevatedYAt(x, z) : TRACK_Y;
    },
    platformYAt(cover) {
      if (!hasElevated) return undefined;
      const [l, r, n, f] = cover.box;
      const cx = (l + r) / 2, cz = (n + f) / 2;
      const probes: readonly Point2[] = [[cx, cz], [l, n], [r, f], [l, f], [r, n]];
      if (!probes.some(([x, z]) => isElevatedPoint(x, z, 5))) return undefined;
      return elevatedYAt(cx, cz) + PLATFORM_OVER_TRACK;
    },
    inLandmarkDeck: (x, z) => (landmarkDeck ? landmarkDeck(x, z) : false),
    buildingCap,
  };
}

/** Cached unified rail elevation model for a city map (pure layout geometry). */
export function cityRailElevation(map: CityMap): RailElevationModel {
  let model = modelCache.get(map);
  if (!model) modelCache.set(map, (model = buildRailElevation(map)));
  return model;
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

  let total = 0, hits = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i]!, b = points[i + 1]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const steps = Math.max(1, Math.ceil(len / CORRIDOR_SAMPLE_STEP));
    for (let s = 0; s < steps; s++) {
      const t = (s + 0.5) / steps;
      total++;
      if (model.isElevatedPoint(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 10)) hits++;
    }
  }
  if (total === 0 || hits / total < MIN_CORRIDOR_ELEVATED_SHARE) return undefined;

  const useLandmarks = options?.includeLandmarks !== false;
  const heightAt = (p: Point2): number => (useLandmarks ? model.elevatedYAt(p[0], p[1]) : VIADUCT_TRACK_Y);

  return {
    heightAt,
    densify(segment: readonly Point2[]): Point2[] {
      if (segment.length < 2) return [...segment];
      const out: Point2[] = [segment[0]!];
      for (let i = 0; i + 1 < segment.length; i++) {
        const a = segment[i]!, b = segment[i + 1]!;
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const steps = Math.max(1, Math.ceil(len / RAMP_SAMPLE_STEP));
        let prevStep = 0, prevY = heightAt(a);
        const endY = heightAt(b);
        for (let s = 1; s < steps; s++) {
          const t = s / steps;
          const mid: Point2 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
          const midY = heightAt(mid);
          const remT = (s - prevStep) / (steps - prevStep);
          const chordY = prevY * (1 - remT) + endY * remT;
          if (Math.abs(midY - chordY) > 0.03) {
            out.push(mid);
            prevStep = s;
            prevY = midY;
          }
        }
        out.push(b);
      }
      return out;
    },
  };
}

/**
 * Computes the unified elevation profile for a baked surface heavy-rail transit line.
 * Underground lines, buses, ferries and street trams remain at their own levels.
 */
export function viaductProfile(cityId: string, line: ResolvedTransitLine, baseY: number): ViaductProfile | undefined {
  if (line.underground || line.mode !== "train" || line.points.length < 2) {
    return undefined;
  }
  return railElevationProfile(cityMap(cityId), line.points, baseY, { includeLandmarks: true });
}

// Kept exported for spatial queries in callers/tests that project onto rail segments.
export { projectOnSegment };
