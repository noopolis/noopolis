// Generic viaduct and bridge deck elevation for baked real-city transit lines.
// Derives surface track height from the city's baked OSM map: rails flagged WAY_BRIDGE
// that pass over solid viaduct buildings run cleanly on top of the viaduct deck.
import { cityMap, type MapBuilding } from "./city-map-data.ts";
import { WAY_BRIDGE, WAY_TUNNEL } from "./city-map-format.ts";
import { pointInRing, projectOnSegment } from "./city-map-plane.ts";
import type { ResolvedTransitLine } from "./city-transit-hubs.ts";
import type { Point2 } from "./street-path-types.ts";

// Vertical clearance above the viaduct deck roof so wheels sit cleanly on top with no z-fighting.
const DECK_CLEARANCE = 0.08;
// Maximum height of a viaduct deck (15.6 m); taller halls such as grand station sheds sit over tracks.
const MAX_VIADUCT_TOP = 6.5;
// Lateral sample half-width covering dual-track offsets on both sides of the line centreline.
const LATERAL_SAMPLE = 1.25;
// Spacing (in scene units) when sampling along an edge for viaduct building intersections.
const EDGE_SAMPLE_STEP = 2;

export interface ViaductProfile {
  /** Returns the elevated track Y at any 2D point near the line. */
  heightAt(point: Point2): number;
  /** Inserts vertices so no linear segment dips below any viaduct building underneath it. */
  densify(points: readonly Point2[]): Point2[];
}

function isBridgeCorridor(cityId: string, points: readonly Point2[]): boolean {
  const map = cityMap(cityId);
  const bridges = map.rails.filter((r) => r.kind === "rail" && (r.flags & WAY_BRIDGE) && !(r.flags & WAY_TUNNEL));
  if (!bridges.length) return false;
  let hits = 0;
  for (const [x, z] of points) {
    let near = false;
    for (const rail of bridges) {
      for (const p of rail.points) {
        if (Math.abs(p[0] - x) < 4 && Math.abs(p[1] - z) < 4) { near = true; break; }
      }
      if (near) break;
    }
    if (near) hits++;
  }
  return hits >= Math.max(2, Math.floor(points.length * 0.3));
}

function candidateBuildings(cityId: string, points: readonly Point2[], baseY: number): MapBuilding[] {
  const map = cityMap(cityId);
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [x, z] of points) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  const pad = LATERAL_SAMPLE + 1;
  return map.buildings.filter((b) => {
    if (b.hidden || b.outline) return false;
    if ((b.base ?? 0) > 1.5 || b.top <= baseY || (b.use === "station" && b.top > MAX_VIADUCT_TOP)) return false;
    const [l, r, n, f] = b.box;
    return r >= minX - pad && l <= maxX + pad && f >= minZ - pad && n <= maxZ + pad;
  });
}

function buildingTopAt(buildings: readonly MapBuilding[], x: number, z: number): number {
  let best = 0;
  for (const b of buildings) {
    const [l, r, n, f] = b.box;
    if (x < l || x > r || z < n || z > f) continue;
    if (b.top > best && pointInRing([x, z], b.rings[0] ?? [])) best = b.top;
  }
  return best;
}

function corridorTopAt(buildings: readonly MapBuilding[], p: Point2, nx: number, nz: number): number {
  return Math.max(
    buildingTopAt(buildings, p[0], p[1]),
    buildingTopAt(buildings, p[0] + nx * LATERAL_SAMPLE, p[1] + nz * LATERAL_SAMPLE),
    buildingTopAt(buildings, p[0] - nx * LATERAL_SAMPLE, p[1] - nz * LATERAL_SAMPLE),
  );
}

/**
 * Computes a continuous viaduct elevation profile for a surface rail line when its alignment
 * runs on OSM bridge/viaduct rails over solid viaduct buildings. Returns undefined for ground lines.
 */
export function viaductProfile(cityId: string, line: ResolvedTransitLine, baseY: number): ViaductProfile | undefined {
  if (line.underground || (line.mode !== "train" && line.mode !== "tram") || line.points.length < 2) {
    return undefined;
  }
  if (!isBridgeCorridor(cityId, line.points)) return undefined;
  const buildings = candidateBuildings(cityId, line.points, baseY);
  if (!buildings.length) return undefined;

  const pts = line.points;
  const n = pts.length;
  const raw = new Array<number>(n).fill(0);
  const cum = new Array<number>(n).fill(0);

  for (let i = 0; i < n; i++) {
    if (i > 0) cum[i] = cum[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]);
    const prev = pts[Math.max(0, i - 1)]!, next = pts[Math.min(n - 1, i + 1)]!;
    const dx = next[0] - prev[0], dz = next[1] - prev[1], len = Math.hypot(dx, dz) || 1;
    raw[i] = corridorTopAt(buildings, pts[i]!, -dz / len, dx / len);
  }

  for (let i = 0; i + 1 < n; i++) {
    const a = pts[i]!, b = pts[i + 1]!;
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
    if (len < EDGE_SAMPLE_STEP) continue;
    const steps = Math.ceil(len / EDGE_SAMPLE_STEP);
    const nx = -dz / len, nz = dx / len;
    let peak = 0;
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const h = corridorTopAt(buildings, [a[0] + dx * t, a[1] + dz * t], nx, nz);
      if (h > peak) peak = h;
    }
    if (peak > raw[i]!) raw[i] = peak;
    if (peak > raw[i + 1]!) raw[i + 1] = peak;
  }

  if (!raw.some((h) => h > baseY)) return undefined;

  // Bridge gaps between viaduct arches smoothly so tracks stay level over streets and rivers.
  const deck = new Array<number>(n).fill(baseY);
  for (let i = 0; i < n; i++) {
    if (raw[i]! > baseY) {
      deck[i] = raw[i]! + DECK_CLEARANCE;
      continue;
    }
    let left = i - 1;
    while (left >= 0 && raw[left]! <= baseY) left--;
    let right = i + 1;
    while (right < n && raw[right]! <= baseY) right++;
    if (left >= 0 && right < n) {
      const span = cum[right]! - cum[left]!;
      const t = span > 0 ? (cum[i]! - cum[left]!) / span : 0.5;
      deck[i] = (raw[left]! + DECK_CLEARANCE) * (1 - t) + (raw[right]! + DECK_CLEARANCE) * t;
    } else if (left >= 0) {
      deck[i] = raw[left]! + DECK_CLEARANCE;
    } else if (right < n) {
      deck[i] = raw[right]! + DECK_CLEARANCE;
    }
  }

  const profileY = (point: Point2): number => {
    let bestD = Infinity, bestY = baseY;
    for (let i = 0; i + 1 < n; i++) {
      const hit = projectOnSegment(point, pts[i]!, pts[i + 1]!);
      if (hit.distance < bestD) {
        bestD = hit.distance;
        bestY = deck[i]! * (1 - hit.t) + deck[i + 1]! * hit.t;
      }
    }
    const direct = buildingTopAt(buildings, point[0], point[1]);
    return Math.max(bestY, direct > baseY ? direct + DECK_CLEARANCE : baseY);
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
