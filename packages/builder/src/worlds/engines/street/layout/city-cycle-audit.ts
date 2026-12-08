// Measures where drawn riders are on a real-city map: on a cycleway or a painted cycle lane, on a carriageway
// shared with cars (`beside` when a cycle path runs alongside it, so the rider could have taken it), on a pavement (a sidewalk band or a footway), on a tram bed outside a crossing, or elsewhere.
// Each ridden stretch is sampled along the line riders keep (its centre line moved by its offset). Pure geometry.
import { CITY_UNIT, type MapArea } from "@noopolis/model";
import { cityMapFor } from "./city-map-crop.ts";
import type { CityMap, MapWay } from "./city-map-data.ts";
import { WAY_AREA, WAY_CYCLE_LANE } from "./city-map-format.ts";
import { CYCLE_LANE_WIDTH, DRIVABLE_WAYS, SIDEWALK_WIDTH, TRAM_BED_HALF, wayHalfWidth, waySidewalkKerbs } from "./city-map-way-width.ts";
import type { Point2 } from "./street-path-types.ts";

export type CycleSurface = "cycle" | "road" | "beside" | "pavement" | "track" | "other";
export const CYCLE_SURFACES: readonly CycleSurface[] = ["cycle", "road", "beside", "pavement", "track", "other"];
/** A cycle path this close (25 m) and running the same way makes a car lane one a rider could have kept off. */
const BESIDE_REACH = 25 / CITY_UNIT;

/** A ridden stretch from a to b with riders `offset` to the right of it, weighted by `riders`. */
export interface RiddenStretch { readonly a: Point2; readonly b: Point2; readonly offset: number; readonly riders: number }

interface Segment { readonly a: Point2; readonly b: Point2; readonly line: number }

/** Segments of many polylines bucketed on a grid, with the polyline each belongs to. */
class SegmentGrid {
  private readonly cells = new Map<string, Segment[]>();
  private readonly size = 8;
  constructor(lines: readonly (readonly Point2[])[]) {
    lines.forEach((points, line) => {
      for (let i = 0; i + 1 < points.length; i++) {
        const a = points[i]!, b = points[i + 1]!, segment = { a, b, line };
        for (let x = Math.floor(Math.min(a[0], b[0]) / this.size); x <= Math.floor(Math.max(a[0], b[0]) / this.size); x++)
          for (let z = Math.floor(Math.min(a[1], b[1]) / this.size); z <= Math.floor(Math.max(a[1], b[1]) / this.size); z++) {
            const key = x + ":" + z;
            (this.cells.get(key) ?? this.cells.set(key, []).get(key)!).push(segment);
          }
      }
    });
  }
  /** Every segment within `reach` of p, with the distance to it. */
  *near(p: Point2, reach: number): Generator<[Segment, number]> {
    const r = Math.ceil(reach / this.size), cx = Math.floor(p[0] / this.size), cz = Math.floor(p[1] / this.size);
    for (let x = cx - r; x <= cx + r; x++) for (let z = cz - r; z <= cz + r; z++) for (const segment of this.cells.get(x + ":" + z) ?? []) {
      const distance = segmentDistance(p, segment.a, segment.b);
      if (distance <= reach) yield [segment, distance];
    }
  }
}

function segmentDistance(p: Point2, a: Point2, b: Point2): number {
  const dx = b[0] - a[0], dz = b[1] - a[1], square = dx * dx + dz * dz;
  const t = square ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / square)) : 0;
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t);
}

/** Classifies points on `map` by the surface drawn under them. */
export function cycleSurfaces(map: CityMap): (p: Point2, heading: Point2) => CycleSurface {
  const ways = map.ways.filter((way) => !(way.flags & WAY_AREA));
  const halves = ways.map(wayHalfWidth);
  const grid = new SegmentGrid(ways.map((way) => way.points));
  const rails = map.rails.filter((rail) => rail.kind === "tram").map((rail) => rail.points);
  const tram = new SegmentGrid(rails);
  const lane = (way: MapWay, half: number): boolean =>
    DRIVABLE_WAYS.has(way.kind) && !!(way.flags & WAY_CYCLE_LANE) && 2 * half > 2 * CYCLE_LANE_WIDTH + 0.8;
  return (p, heading) => {
    let cycle = false, road = false, pavement = false;
    for (const [segment, distance] of grid.near(p, 4)) {
      const way = ways[segment.line]!, half = halves[segment.line]!;
      if (way.kind === "cycleway" && distance <= half + 0.05) cycle = true;
      else if (lane(way, half) && distance >= half - CYCLE_LANE_WIDTH - 0.05 && distance <= half + 0.05) cycle = true;
      else if (DRIVABLE_WAYS.has(way.kind) && distance <= half) road = true;
      else if (DRIVABLE_WAYS.has(way.kind) && distance <= half + SIDEWALK_WIDTH && waySidewalkKerbs(way).some(Boolean)) pavement = true;
      else if ((way.kind === "footway" || way.kind === "pedestrian" || way.kind === "steps") && distance <= half) pavement = true;
    }
    if (cycle) return "cycle";
    for (const [segment] of tram.near(p, TRAM_BED_HALF)) {
      // Riding across the rails at a crossing is allowed; riding along them is not.
      const rx = segment.b[0] - segment.a[0], rz = segment.b[1] - segment.a[1];
      const along = Math.abs(rx * heading[0] + rz * heading[1]) / (Math.hypot(rx, rz) || 1);
      if (along > 0.7) return "track";
    }
    if (road) {
      for (const [segment] of grid.near(p, BESIDE_REACH)) {
        const way = ways[segment.line]!;
        if (way.kind !== "cycleway" && !lane(way, halves[segment.line]!)) continue;
        const rx = segment.b[0] - segment.a[0], rz = segment.b[1] - segment.a[1];
        if (Math.abs(rx * heading[0] + rz * heading[1]) / (Math.hypot(rx, rz) || 1) > 0.9) return "beside";
      }
      return "road";
    }
    return pavement ? "pavement" : "other";
  };
}

/** Riders on each surface, summed over the stretches sampled every half unit and weighted by riders and length. */
export function auditCycleRides(map: CityMap, stretches: readonly RiddenStretch[]): Record<CycleSurface, number> {
  const surface = cycleSurfaces(map);
  const out: Record<CycleSurface, number> = { cycle: 0, road: 0, beside: 0, pavement: 0, track: 0, other: 0 };
  for (const { a, b, offset, riders } of stretches) {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 1e-3 || riders <= 0) continue;
    const ux = (b[0] - a[0]) / length, uz = (b[1] - a[1]) / length, steps = Math.max(1, Math.round(length / 0.5));
    for (let i = 0; i < steps; i++) {
      const s = (i + 0.5) / steps * length;
      out[surface([a[0] + ux * s - uz * offset, a[1] + uz * s + ux * offset], [ux, uz])] += riders / steps;
    }
  }
  return out;
}

/** `auditCycleRides` on the map a city project is laid out on. */
export function auditCityCycleRides(cityId: string, mapArea: MapArea | undefined, stretches: readonly RiddenStretch[]): Record<CycleSurface, number> {
  return auditCycleRides(cityMapFor(cityId, mapArea), stretches);
}
