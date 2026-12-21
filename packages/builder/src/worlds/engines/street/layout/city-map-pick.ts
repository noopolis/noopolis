// Which map building a view ray meets first: the ray's ground track is walked through the map's grid of building
// boxes, and each building near it is tested as an upright prism from its floor to its roof, the way the backdrop
// raises it. Only the few dozen buildings along the track are tested, so hovering costs microseconds.
import { inFootprint } from "../../../shared/layout/index.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { houseboatPrism, waterLevel } from "./city-canal-level.ts";
import type { Point2 } from "./street-path-types.ts";

export type Vec3 = readonly [number, number, number];

// The highest roof of the map stays under this, in units; the grid is walked in steps of half a cell.
const CEILING = 40, STEP = 12;

/** The floor and roof a building's walls rise between, as the backdrop draws them. */
export function prismOf(b: MapBuilding, city?: string): [floor: number, top: number] {
  if (b.use === "houseboat") return houseboatPrism(b, city);
  return [GROUND_Y + b.base, GROUND_Y + Math.max(b.top, b.base + .4)];
}

/** The building a ray from `origin` along `toward` (pointing at the viewer) meets nearest the viewer; buildings
 * `skip` rules out (places, outlines) are passed through. */
export function pickMapBuilding(
  map: CityMap, origin: Vec3, toward: Vec3, skip: (b: MapBuilding) => boolean,
  ringsOf?: (b: MapBuilding) => readonly (readonly Point2[])[],
): MapBuilding | undefined {
  const [ox, oy, oz] = origin, [dx, dy, dz] = toward;
  // The stretch of ray between the ground and the ceiling, and its ground track.
  const t0 = Math.abs(dy) < 1e-9 ? -1e3 : (Math.min(GROUND_Y, waterLevel(map.city)) - .1 - oy) / dy, t1 = Math.abs(dy) < 1e-9 ? 1e3 : (CEILING - oy) / dy;
  const lo = Math.min(t0, t1), hi = Math.max(t0, t1);
  const flat = Math.hypot(dx, dz), length = (hi - lo) * flat;
  const seen = new Set<MapBuilding>();
  for (let s = 0; s <= length + STEP; s += STEP) {
    const t = lo + Math.min(length, s) / (flat || 1);
    for (const b of map.buildingsNear(ox + dx * t, oz + dz * t, STEP)) seen.add(b);
    if (!flat) break;
  }
  let best: MapBuilding | undefined, nearest = -Infinity;
  for (const b of seen) {
    if (skip(b)) continue;
    const rings = ringsOf ? ringsOf(b) : b.rings;
    if ((rings[0]?.length ?? 0) < 3) continue;
    const hit = prismHit(b, origin, toward, lo, hi, map.city, rings);
    if (hit !== undefined && hit > nearest) [best, nearest] = [b, hit];
  }
  return best;
}

/** How far along the ray (from `origin` along `toward`) it last stands in a building's prism, within [lo, hi]. */
export function prismHit(
  b: MapBuilding, origin: Vec3, toward: Vec3, lo = -Infinity, hi = Infinity, city?: string,
  rings: readonly (readonly Point2[])[] = b.rings,
): number | undefined {
  const [floor, top] = prismOf(b, city), oy = origin[1], dy = toward[1] || 1e-9;
  const ya = (floor - oy) / dy, yb = (top - oy) / dy;
  return lastInside(rings, origin, toward, Math.max(lo, Math.min(ya, yb)), Math.min(hi, Math.max(ya, yb)));
}

// The greatest t in [from, to] where the ray's ground point lies on the footprint.
function lastInside(rings: readonly (readonly Point2[])[], [ox, , oz]: Vec3, [dx, , dz]: Vec3, from: number, to: number): number | undefined {
  if (to < from) return undefined;
  const at = (t: number): Point2 => [ox + dx * t, oz + dz * t];
  // Where the track crosses the footprint's edges splits [from, to] into runs wholly inside or outside.
  const cuts = [from, to];
  for (const ring of rings)
    for (let i = 0; i < ring.length; i++) {
      const [ax, az] = ring[i]!, [bx, bz] = ring[(i + 1) % ring.length]!;
      const ex = bx - ax, ez = bz - az, det = dx * ez - dz * ex;
      if (Math.abs(det) < 1e-12) continue;
      const t = ((ax - ox) * ez - (az - oz) * ex) / det, u = ((ax - ox) * dz - (az - oz) * dx) / det;
      if (u >= 0 && u <= 1 && t > from && t < to) cuts.push(t);
    }
  cuts.sort((p, q) => q - p);
  for (let i = 0; i + 1 < cuts.length; i++)
    if (inFootprint(at((cuts[i]! + cuts[i + 1]!) / 2), rings)) return cuts[i];
  return undefined;
}
