// Unified rail and viaduct elevation for both scenery trains (city-map-trains.ts) and baked
// real-city transit lines (city-transit-lower.ts, street-transit-world.ts).
// Combines bespoke landmark station track decks (MapLandmark.trackElevation) with generic
// OSM WAY_BRIDGE viaduct deck clearance over solid buildings in a single spatially indexed profile.
import { cityMap, type CityMap, type MapBuilding } from "./city-map-data.ts";
import { WAY_BRIDGE, WAY_TUNNEL } from "./city-map-format.ts";
import { landmarkTrackElevation } from "./city-map-landmarks.ts";
import { pointInRing, projectOnSegment } from "./city-map-plane.ts";
import type { ResolvedTransitLine } from "./city-transit-hubs.ts";
import type { Point2 } from "./street-path-types.ts";

// Vertical clearance above building-derived viaduct roofs so wheels sit cleanly on top with no z-fighting.
const DECK_CLEARANCE = 0.08;
// Maximum height of a viaduct deck (15.6 m); taller station halls sit over tracks rather than beneath them.
const MAX_VIADUCT_TOP = 6.5;
// Lateral sample half-width covering dual-track offsets on both sides of the line centreline.
const LATERAL_SAMPLE = 1.25;
// Spacing (in scene units) when sampling along an edge for viaduct or landmark elevation changes.
const EDGE_SAMPLE_STEP = 2;
// Uniform spacing (in scene units) used to measure what fraction of a corridor's length runs on WAY_BRIDGE rails.
const BRIDGE_SAMPLE_STEP = 6;
// A corridor counts as an elevated viaduct when at least half its length runs on WAY_BRIDGE rails
// (distinguishing continuous viaducts like Berlin's Stadtbahn from ground rail crossing occasional canals/rivers).
const MIN_BRIDGE_LENGTH_SHARE = 0.5;
const BRIDGE_CELL = 4;
const BLD_CELL = 16;
const SEG_CELL = 16;

export interface ViaductProfile {
  /** Returns the elevated track Y at any 2D point near the corridor. */
  heightAt(point: Point2): number;
  /** Inserts vertices so no linear segment dips below viaduct roofs or deviates from station ramps. */
  densify(points: readonly Point2[]): Point2[];
}

interface MapElevationIndex {
  readonly landmarkElev: ((x: number, z: number) => number | undefined) | null;
  readonly hasBridges: boolean;
  readonly bridgeCells: Map<number, Point2[]>;
  readonly buildingCells: Map<number, MapBuilding[]>;
}

const cellKey = (cx: number, cz: number): number => (cx + 32768) * 65536 + (cz + 32768);
const indexCache = new WeakMap<CityMap, MapElevationIndex>();

function mapElevationIndex(map: CityMap): MapElevationIndex {
  const cached = indexCache.get(map);
  if (cached) return cached;

  const landmarkElev = landmarkTrackElevation(map);
  const bridgeCells = new Map<number, Point2[]>();
  let hasBridges = false;
  for (const r of map.rails) {
    if (r.kind !== "rail" || !(r.flags & WAY_BRIDGE) || (r.flags & WAY_TUNNEL)) continue;
    hasBridges = true;
    for (const p of r.points) {
      const k = cellKey(Math.floor(p[0] / BRIDGE_CELL), Math.floor(p[1] / BRIDGE_CELL));
      const list = bridgeCells.get(k);
      if (list) list.push(p);
      else bridgeCells.set(k, [p]);
    }
  }

  const buildingCells = new Map<number, MapBuilding[]>();
  if (hasBridges) {
    for (const b of map.buildings) {
      if (b.hidden || b.outline || (b.base ?? 0) > 1.5 || (b.use === "station" && b.top > MAX_VIADUCT_TOP)) continue;
      const [l, r, n, f] = b.box;
      const minCx = Math.floor(l / BLD_CELL), maxCx = Math.floor(r / BLD_CELL);
      const minCz = Math.floor(n / BLD_CELL), maxCz = Math.floor(f / BLD_CELL);
      for (let cx = minCx; cx <= maxCx; cx++) {
        for (let cz = minCz; cz <= maxCz; cz++) {
          const k = cellKey(cx, cz);
          const list = buildingCells.get(k);
          if (list) list.push(b);
          else buildingCells.set(k, [b]);
        }
      }
    }
  }

  const built: MapElevationIndex = { landmarkElev, hasBridges, bridgeCells, buildingCells };
  indexCache.set(map, built);
  return built;
}

function nearBridge(cells: Map<number, Point2[]>, x: number, z: number): boolean {
  const cx = Math.floor(x / BRIDGE_CELL), cz = Math.floor(z / BRIDGE_CELL);
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      const pts = cells.get(cellKey(cx + dx, cz + dz));
      if (!pts) continue;
      for (const p of pts) {
        if (Math.abs(p[0] - x) < 4 && Math.abs(p[1] - z) < 4) return true;
      }
    }
  }
  return false;
}

function isBridgeCorridor(index: MapElevationIndex, points: readonly Point2[]): boolean {
  if (!index.hasBridges) return false;
  let total = 0, hits = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i]!, b = points[i + 1]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const steps = Math.max(1, Math.ceil(len / BRIDGE_SAMPLE_STEP));
    for (let s = 0; s < steps; s++) {
      const t = (s + 0.5) / steps;
      total++;
      if (nearBridge(index.bridgeCells, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)) hits++;
    }
  }
  return total >= 2 && hits / total >= MIN_BRIDGE_LENGTH_SHARE;
}

function buildingTopAt(cells: Map<number, MapBuilding[]>, x: number, z: number, baseY: number): number {
  const bucket = cells.get(cellKey(Math.floor(x / BLD_CELL), Math.floor(z / BLD_CELL)));
  if (!bucket) return 0;
  let best = 0;
  for (const b of bucket) {
    if (b.top <= best || b.top <= baseY) continue;
    const [l, r, n, f] = b.box;
    if (x < l || x > r || z < n || z > f) continue;
    if (pointInRing([x, z], b.rings[0] ?? [])) best = b.top;
  }
  return best;
}

function corridorTopAt(cells: Map<number, MapBuilding[]>, p: Point2, nx: number, nz: number, baseY: number): number {
  return Math.max(
    buildingTopAt(cells, p[0], p[1], baseY),
    buildingTopAt(cells, p[0] + nx * LATERAL_SAMPLE, p[1] + nz * LATERAL_SAMPLE, baseY),
    buildingTopAt(cells, p[0] - nx * LATERAL_SAMPLE, p[1] - nz * LATERAL_SAMPLE, baseY),
  );
}

/**
 * Computes a continuous rail elevation profile over a 2D corridor by unifying landmark station
 * `trackElevation` overrides with generic `WAY_BRIDGE` viaduct roof clearance. Returns undefined
 * when the corridor stays at `baseY` everywhere.
 */
export function railElevationProfile(
  map: CityMap,
  points: readonly Point2[],
  baseY: number,
  options?: { includeLandmarks?: boolean },
): ViaductProfile | undefined {
  if (points.length < 2) return undefined;
  const index = mapElevationIndex(map);
  const landmarkElev = options?.includeLandmarks !== false ? index.landmarkElev : null;
  const bridge = isBridgeCorridor(index, points);
  if (!landmarkElev && !bridge) return undefined;

  const sampleAt = (p: Point2, nx: number, nz: number): number => {
    const lmY = landmarkElev ? (landmarkElev(p[0], p[1]) ?? baseY) : baseY;
    const roof = bridge ? corridorTopAt(index.buildingCells, p, nx, nz, baseY) : 0;
    const vdY = roof > baseY ? roof + DECK_CLEARANCE : baseY;
    const y = Math.max(lmY, vdY);
    return y > baseY ? y : 0;
  };

  const n = points.length;
  const raw = new Array<number>(n).fill(0);
  const cum = new Array<number>(n).fill(0);

  for (let i = 0; i < n; i++) {
    if (i > 0) cum[i] = cum[i - 1]! + Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]);
    const prev = points[Math.max(0, i - 1)]!, next = points[Math.min(n - 1, i + 1)]!;
    const dx = next[0] - prev[0], dz = next[1] - prev[1], len = Math.hypot(dx, dz) || 1;
    raw[i] = sampleAt(points[i]!, -dz / len, dx / len);
  }

  for (let i = 0; i + 1 < n; i++) {
    const a = points[i]!, b = points[i + 1]!;
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
    if (len < EDGE_SAMPLE_STEP) continue;
    const steps = Math.ceil(len / EDGE_SAMPLE_STEP);
    const nx = -dz / len, nz = dx / len;
    let peak = 0;
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const h = sampleAt([a[0] + dx * t, a[1] + dz * t], nx, nz);
      if (h > peak) peak = h;
    }
    if (peak > raw[i]!) raw[i] = peak;
    if (peak > raw[i + 1]!) raw[i + 1] = peak;
  }

  if (!raw.some((h) => h > baseY)) return undefined;

  // Bridge gaps between elevated arches and station decks smoothly so tracks stay level over streets and rivers.
  const deck = new Array<number>(n).fill(baseY);
  for (let i = 0; i < n; i++) {
    if (raw[i]! > baseY) {
      deck[i] = raw[i]!;
      continue;
    }
    if (!bridge) {
      deck[i] = baseY;
      continue;
    }
    let left = i - 1;
    while (left >= 0 && raw[left]! <= baseY) left--;
    let right = i + 1;
    while (right < n && raw[right]! <= baseY) right++;
    if (left >= 0 && right < n) {
      const span = cum[right]! - cum[left]!;
      const t = span > 0 ? (cum[i]! - cum[left]!) / span : 0.5;
      deck[i] = raw[left]! * (1 - t) + raw[right]! * t;
    } else if (left >= 0) {
      deck[i] = raw[left]!;
    } else if (right < n) {
      deck[i] = raw[right]!;
    }
  }

  // Spatial bucket of corridor segments so profileY(point) is O(1) along the line.
  const segCells = new Map<number, number[]>();
  for (let i = 0; i + 1 < n; i++) {
    const a = points[i]!, b = points[i + 1]!;
    const minCx = Math.floor(Math.min(a[0], b[0]) / SEG_CELL) - 1;
    const maxCx = Math.floor(Math.max(a[0], b[0]) / SEG_CELL) + 1;
    const minCz = Math.floor(Math.min(a[1], b[1]) / SEG_CELL) - 1;
    const maxCz = Math.floor(Math.max(a[1], b[1]) / SEG_CELL) + 1;
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const k = cellKey(cx, cz);
        const list = segCells.get(k);
        if (list) list.push(i);
        else segCells.set(k, [i]);
      }
    }
  }

  const profileY = (point: Point2): number => {
    let bestD = Infinity, bestY = baseY;
    const nearSegs = segCells.get(cellKey(Math.floor(point[0] / SEG_CELL), Math.floor(point[1] / SEG_CELL)));
    if (nearSegs) {
      for (const i of nearSegs) {
        const hit = projectOnSegment(point, points[i]!, points[i + 1]!);
        if (hit.distance < bestD) {
          bestD = hit.distance;
          bestY = deck[i]! * (1 - hit.t) + deck[i + 1]! * hit.t;
        }
      }
    } else {
      for (let i = 0; i + 1 < n; i++) {
        const hit = projectOnSegment(point, points[i]!, points[i + 1]!);
        if (hit.distance < bestD) {
          bestD = hit.distance;
          bestY = deck[i]! * (1 - hit.t) + deck[i + 1]! * hit.t;
        }
      }
    }
    const lmY = landmarkElev ? (landmarkElev(point[0], point[1]) ?? baseY) : baseY;
    const direct = bridge ? buildingTopAt(index.buildingCells, point[0], point[1], baseY) : 0;
    const vdY = direct > baseY ? direct + DECK_CLEARANCE : baseY;
    return Math.max(bestY, lmY, vdY);
  };

  return {
    heightAt: profileY,
    densify(segment: readonly Point2[]): Point2[] {
      if (segment.length < 2) return [...segment];
      const out: Point2[] = [segment[0]!];
      for (let i = 0; i + 1 < segment.length; i++) {
        const a = segment[i]!, b = segment[i + 1]!;
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const steps = Math.max(1, Math.ceil(len / EDGE_SAMPLE_STEP));
        let prevStep = 0, prevY = profileY(a);
        const endY = profileY(b);
        for (let s = 1; s < steps; s++) {
          const t = s / steps;
          const mid: Point2 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
          const midY = profileY(mid);
          const remT = (s - prevStep) / (steps - prevStep);
          const chordY = prevY * (1 - remT) + endY * remT;
          if (midY > chordY + 0.01 || Math.abs(midY - chordY) > 0.15) {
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
 * Computes the unified elevation profile for a baked surface transit line. Heavy rail lines
 * combine landmark station decks with generic viaduct clearance; trams use viaduct clearance only.
 */
export function viaductProfile(cityId: string, line: ResolvedTransitLine, baseY: number): ViaductProfile | undefined {
  if (line.underground || (line.mode !== "train" && line.mode !== "tram") || line.points.length < 2) {
    return undefined;
  }
  return railElevationProfile(cityMap(cityId), line.points, baseY, { includeLandmarks: line.mode === "train" });
}
