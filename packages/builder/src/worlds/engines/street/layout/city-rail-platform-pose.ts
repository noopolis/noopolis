// Resolves surface and elevated railway stop waiting poses onto mapped OSM platforms clear of all rail tracks.
// Pure layout geometry (no three.js, no DOM).
import type { CityMap, MapCover } from "./city-map-data.ts";
import { RAILWAY_PLATFORM_Y, TRACK_Y, VIADUCT_DECK_DROP } from "./city-map-levels.ts";
import { cityRailElevation } from "./city-transit-elevation.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

const SEARCH_RADIUS = 32;
const PREFERRED_RAIL_CLEARANCE = 1.2;
const MIN_RAIL_CLEARANCE = 0.9;
const PLATFORM_INSETS = [1.2, 1.0, 0.8, 0.6] as const;
const GROUND_FALLBACK_OFFSET = 1.6;
// Stays inside the drawn viaduct deck (half-width 1.375u, parapet inner edge 1.215u) while clear of trains.
const ELEVATED_FALLBACK_OFFSET = 1.15;
const RAILWAY_PLATFORM_PROBE_DIST = 4;

function pointInRing(pt: Point2, ring: readonly Point2[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!, b = ring[j]!;
    if (((a[1] > pt[1]) !== (b[1] > pt[1])) && (pt[0] < ((b[0] - a[0]) * (pt[1] - a[1])) / (b[1] - a[1]) + a[0])) {
      inside = !inside;
    }
  }
  return inside;
}

function pointInPolygon(pt: Point2, rings: readonly (readonly Point2[])[]): boolean {
  const outer = rings[0];
  if (!outer || outer.length < 3 || !pointInRing(pt, outer)) return false;
  for (let i = 1; i < rings.length; i++) {
    if (pointInRing(pt, rings[i]!)) return false;
  }
  return true;
}

function projectOnSeg(pt: Point2, a: Point2, b: Point2): { readonly x: number; readonly z: number; readonly dist: number } {
  const dx = b[0] - a[0], dz = b[1] - a[1], lenSq = dx * dx + dz * dz;
  const t = lenSq > 1e-12 ? Math.max(0, Math.min(1, ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dz) / lenSq)) : 0;
  const x = a[0] + t * dx, z = a[1] + t * dz;
  return { x, z, dist: Math.hypot(pt[0] - x, pt[1] - z) };
}

function collectNearbyRailSegments(map: CityMap, at: Point2): readonly (readonly [Point2, Point2])[] {
  const segs: [Point2, Point2][] = [];
  for (const rail of map.rails) {
    if (rail.kind !== "rail") continue;
    for (let i = 0; i + 1 < rail.points.length; i++) {
      const a = rail.points[i]!, b = rail.points[i + 1]!;
      const mx = (a[0] + b[0]) * 0.5, mz = (a[1] + b[1]) * 0.5;
      if (Math.hypot(mx - at[0], mz - at[1]) <= SEARCH_RADIUS + Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.5) {
        segs.push([a, b]);
      }
    }
  }
  return segs;
}

function minRailDist(pt: Point2, segs: readonly (readonly [Point2, Point2])[]): number {
  let best = Infinity;
  for (const [a, b] of segs) {
    const d = projectOnSeg(pt, a, b).dist;
    if (d < best) best = d;
  }
  return best;
}

// Mirrors city-detail-rails.ts railwayPlatform(): true when any of the 5 box probes lies within 4u of a rail track.
function isRailwayPlatform(map: CityMap, cover: MapCover): boolean {
  const [l, r, n, f] = cover.box;
  const probes: readonly Point2[] = [[(l + r) / 2, (n + f) / 2], [l, n], [r, f], [l, f], [r, n]];
  for (const rail of map.rails) {
    if (rail.kind !== "rail") continue;
    for (let i = 0; i + 1 < rail.points.length; i++) {
      const a = rail.points[i]!, b = rail.points[i + 1]!;
      if (Math.max(a[0], b[0]) < l - RAILWAY_PLATFORM_PROBE_DIST || Math.min(a[0], b[0]) > r + RAILWAY_PLATFORM_PROBE_DIST) continue;
      if (Math.max(a[1], b[1]) < n - RAILWAY_PLATFORM_PROBE_DIST || Math.min(a[1], b[1]) > f + RAILWAY_PLATFORM_PROBE_DIST) continue;
      for (const probe of probes) {
        if (projectOnSeg(probe, a, b).dist <= RAILWAY_PLATFORM_PROBE_DIST) return true;
      }
    }
  }
  return false;
}

function platformSurfaceY(map: CityMap, cover: MapCover, stopY: number): number {
  if (stopY > TRACK_Y + 0.5) return stopY;
  const elevPlatY = cityRailElevation(map).platformYAt(cover);
  if (elevPlatY !== undefined) return elevPlatY;
  return isRailwayPlatform(map, cover) ? RAILWAY_PLATFORM_Y : stopY;
}

function ringCentroid(ring: readonly Point2[]): Point2 {
  let x = 0, z = 0;
  for (const p of ring) { x += p[0]; z += p[1]; }
  const n = ring.length || 1;
  return [x / n, z / n];
}

function ringNear(ring: readonly Point2[], at: Point2, radius: number): boolean {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of ring) {
    if (p[0] < minX) minX = p[0];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] < minZ) minZ = p[1];
    if (p[1] > maxZ) maxZ = p[1];
  }
  return at[0] >= minX - radius && at[0] <= maxX + radius && at[1] >= minZ - radius && at[1] <= maxZ + radius;
}

function tangentAt(points: readonly Point2[] | undefined, at: Point2): Point2 | undefined {
  if (!points || points.length < 2) return undefined;
  let bestDist = Infinity, bestIdx = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    const d = projectOnSeg(at, points[i]!, points[i + 1]!).dist;
    if (d < bestDist) { bestDist = d; bestIdx = i; }
  }
  const a = points[bestIdx]!, b = points[bestIdx + 1]!;
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
  return len > 1e-6 ? [dx / len, dz / len] : undefined;
}

/**
 * Places a surface or elevated rail stop waiting pose onto a real OSM platform polygon clear of all rail tracks,
 * matching the renderer's drawn platform surface height.
 * Falls back to a clear perpendicular offset from the track centerline (staying on the drawn viaduct deck when elevated)
 * when no platform polygon is mapped nearby.
 */
export function resolveRailPlatformPose(
  map: CityMap | undefined,
  stopAt: Point2,
  stopY: number,
  linePoints?: readonly Point2[],
): Point3 {
  if (!map) return [stopAt[0], stopY, stopAt[1]];
  const rails = collectNearbyRailSegments(map, stopAt);

  // If the stop is already inside a platform and well clear of every rail, keep its XZ and match the platform height.
  const nearPlatforms = map.cover.filter(
    (c) => c.kind === "platform" && (c.rings[0]?.length ?? 0) >= 3 && ringNear(c.rings[0]!, stopAt, SEARCH_RADIUS),
  );
  const containing = nearPlatforms.find((p) => pointInPolygon(stopAt, p.rings));
  if (containing && minRailDist(stopAt, rails) >= PREFERRED_RAIL_CLEARANCE) {
    return [stopAt[0], platformSurfaceY(map, containing, stopY), stopAt[1]];
  }

  let bestClearPt: Point2 | undefined;
  let bestClearPlatform: MapCover | undefined;
  let bestClearDist = Infinity;
  let bestFallbackPt: Point2 | undefined;
  let bestFallbackPlatform: MapCover | undefined;
  let bestFallbackRailDist = -1;

  const consider = (cand: Point2, platform: MapCover): void => {
    if (!pointInPolygon(cand, platform.rings)) return;
    const rd = minRailDist(cand, rails);
    const dist = Math.hypot(cand[0] - stopAt[0], cand[1] - stopAt[1]);
    if (rd >= PREFERRED_RAIL_CLEARANCE) {
      if (dist < bestClearDist) {
        bestClearDist = dist;
        bestClearPt = cand;
        bestClearPlatform = platform;
      }
    } else if (rd >= MIN_RAIL_CLEARANCE && rd > bestFallbackRailDist) {
      bestFallbackRailDist = rd;
      bestFallbackPt = cand;
      bestFallbackPlatform = platform;
    }
  };

  for (const platform of nearPlatforms) {
    const outer = platform.rings[0]!;
    consider(ringCentroid(outer), platform);
    for (let i = 0; i < outer.length; i++) {
      const a = outer[i]!, b = outer[(i + 1) % outer.length]!;
      const pr = projectOnSeg(stopAt, a, b);
      if (pr.dist > SEARCH_RADIUS) continue;
      const ex = b[0] - a[0], ez = b[1] - a[1], el = Math.hypot(ex, ez);
      if (el < 1e-6) continue;
      const nx = -ez / el, nz = ex / el;
      for (const inset of PLATFORM_INSETS) {
        consider([pr.x + nx * inset, pr.z + nz * inset], platform);
        consider([pr.x - nx * inset, pr.z - nz * inset], platform);
      }
    }
  }

  if (bestClearPt && bestClearPlatform) {
    return [bestClearPt[0], platformSurfaceY(map, bestClearPlatform, stopY), bestClearPt[1]];
  }
  if (bestFallbackPt && bestFallbackPlatform) {
    return [bestFallbackPt[0], platformSurfaceY(map, bestFallbackPlatform, stopY), bestFallbackPt[1]];
  }

  // Unmapped platform fallback: step perpendicularly off the track centerline toward the side clearest of rails.
  // When elevated without a mapped platform slab, stay on the drawn viaduct deck walkway shoulder and match its height.
  const elevated = stopY > TRACK_Y + 0.5;
  const offset = elevated ? ELEVATED_FALLBACK_OFFSET : GROUND_FALLBACK_OFFSET;
  const fallbackY = elevated ? cityRailElevation(map).trackYAt(stopAt[0], stopAt[1]) - VIADUCT_DECK_DROP : stopY;
  const tan = tangentAt(linePoints, stopAt);
  if (tan) {
    const left: Point2 = [stopAt[0] - tan[1] * offset, stopAt[1] + tan[0] * offset];
    const right: Point2 = [stopAt[0] + tan[1] * offset, stopAt[1] - tan[0] * offset];
    const chosen = minRailDist(left, rails) >= minRailDist(right, rails) ? left : right;
    return [chosen[0], fallbackY, chosen[1]];
  }
  return [stopAt[0], fallbackY, stopAt[1]];
}
