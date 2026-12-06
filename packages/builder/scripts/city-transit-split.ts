// Pure split and segment-validation rules for baking real-city OSM transit routes.
// Shared contract for all city transit bakes (Amsterdam, Berlin, Florence, Tokyo, Paris):
//
// 1. Off-map split rule: split a route only when it genuinely leaves the map (an off-outline
//    excursion longer than MAX_OFF_MAP_LENGTH or deeper than MAX_OFF_MAP_DEPTH outside
//    map.outline, such as Florence T2 looping out to Piazza della Liberta). Never split on
//    brief outline grazes (Amsterdam bus-18/22 dipping ~3 units, Berlin bus-123 dipping ~20
//    units along Perleberger Strasse) or before deduplicating stop/platform member pairs.
// 2. In-extent infrastructure rule: for non-underground surface lines, every sub-segment
//    midpoint and snapped stop inside map.outline must sit on mapped infrastructure for that
//    mode: rail tracks for trains (<= 3 units), tram tracks for trams (<= 3 units), and
//    drivable ways for buses (<= 5 units, excluding cycleways, footways and steps).
import { pointInPolygon, type P } from "./city-map-geometry.ts";
import type { CityLineTimetable, CityTransitBakeOptions } from "./city-transit-timetable-types.ts";

/** Maximum cumulative off-outline distance (scene units) tolerated in one inter-stop segment. */
export const MAX_OFF_MAP_LENGTH = 80;
/** Maximum perpendicular excursion (scene units) outside map.outline before splitting a run. */
export const MAX_OFF_MAP_DEPTH = 25;

/** Road kinds a bus may drive on: excludes cycleways, footways and steps; keeps historic ZTL pedestrian streets. */
export const DRIVABLE_WAY_KINDS: ReadonlySet<string> = new Set(["main", "street", "service", "pedestrian", "busway"]);

export interface SpatialLineIndex {
  near(point: P, reach: number): { distance: number } | null | undefined;
}

export interface TransitBakeContext {
  outline: readonly P[];
  railIdx: SpatialLineIndex;
  tramIdx: SpatialLineIndex;
  wayIdx: SpatialLineIndex;
}

/** Shortest Euclidean distance from a point to a closed polygon's boundary edges. */
export function distanceToPolygonEdge(p: P, ring: readonly P[]): number {
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
    const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2)) : 0;
    const d = Math.hypot(p[0] - (a[0] + dx * t), p[1] - (a[1] + dz * t));
    if (d < best) best = d;
  }
  return best;
}

/** True when a point lies beyond the brief-graze margin outside `outline` and marks a true off-map run. */
export function farOutsideOutline(p: P, outline: readonly P[]): boolean {
  return !pointInPolygon(p, outline) && distanceToPolygonEdge(p, outline) > MAX_OFF_MAP_DEPTH;
}

/** True when an off-outline stop should split a stop run; underground runs stay joined only when opted in. */
export function shouldFlushOffOutline(
  p: P,
  spec: Pick<CityLineTimetable, "underground">,
  outline: readonly P[],
  options: Pick<CityTransitBakeOptions, "allowOffOutlineUnderground"> = {},
): boolean {
  return !(spec.underground && options.allowOffOutlineUnderground) && farOutsideOutline(p, outline);
}

function pointOnMappedSurface(p: P, spec: Pick<CityLineTimetable, "mode" | "underground">, ctx: TransitBakeContext): boolean {
  if (spec.underground) return true;
  if (spec.mode === "train") return !!ctx.railIdx.near(p, 3);
  if (spec.mode === "tram") return !!ctx.tramIdx.near(p, 3);
  if (spec.mode === "bus") return !!ctx.wayIdx.near(p, 5);
  return true;
}

/**
 * Checks whether one traced inter-stop polyline stays part of the in-map run:
 * - Tolerates brief dips outside `map.outline` up to MAX_OFF_MAP_LENGTH and MAX_OFF_MAP_DEPTH.
 * - Requires every in-outline midpoint and in-outline endpoint of surface lines to stay on
 *   mapped tracks or drivable ways (excluding cycleways, footways and steps for buses).
 */
export function segmentAllowed(
  pts: readonly P[],
  spec: Pick<CityLineTimetable, "mode" | "underground">,
  ctx: TransitBakeContext,
  options: Pick<CityTransitBakeOptions, "allowOffOutlineUnderground"> = {},
): boolean {
  if (pts.length < 2) return true;
  const first = pts[0]!, last = pts.at(-1)!;
  if (spec.underground && options.allowOffOutlineUnderground) {
    // Underground runs are unseen between stations, so passing outside map.outline is allowed when both ends are inside.
    return pointInPolygon(first, ctx.outline) && pointInPolygon(last, ctx.outline);
  }
  if (pointInPolygon(first, ctx.outline) && !pointOnMappedSurface(first, spec, ctx)) return false;
  if (pointInPolygon(last, ctx.outline) && !pointOnMappedSurface(last, spec, ctx)) return false;

  let offLength = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!, b = pts[i]!;
    const mid: P = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (!pointInPolygon(mid, ctx.outline)) {
      offLength += Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (offLength > MAX_OFF_MAP_LENGTH || distanceToPolygonEdge(mid, ctx.outline) > MAX_OFF_MAP_DEPTH) {
        return false;
      }
      continue;
    }
    if (!pointOnMappedSurface(mid, spec, ctx)) return false;
  }
  return true;
}

/** Stitches consecutive inter-stop segments back into a single polyline without duplicating junction points. */
export const stitchSegments = <T>(segments: readonly (readonly T[])[]): T[] =>
  segments.reduce<T[]>((out, seg) => (out.push(...(out.length ? seg.slice(1) : seg)), out), []);

export interface SplitRun<S> {
  stops: S[];
  snappedStops: P[];
  path: P[];
  layers?: number[] | undefined;
}

/** Splits a traced stop run at every disallowed inter-stop segment and returns all contiguous runs with >= 2 stops. */
export function splitTracedRun<S>(
  stops: readonly S[],
  traced: {
    snappedStops: readonly P[];
    segments: readonly (readonly P[])[];
    segmentLayers?: readonly (readonly number[])[] | undefined;
  },
  spec: Pick<CityLineTimetable, "mode" | "underground">,
  ctx: TransitBakeContext,
  options: Pick<CityTransitBakeOptions, "allowOffOutlineUnderground"> = {},
): SplitRun<S>[] {
  const out: SplitRun<S>[] = [];
  let start = 0;
  for (let i = 0; i <= traced.segments.length; i++) {
    if (i < traced.segments.length && segmentAllowed(traced.segments[i]!, spec, ctx, options)) continue;
    const count = i - start + 1;
    if (count >= 2) {
      const subSnapped = traced.snappedStops.slice(start, i + 1);
      const subPath = stitchSegments(traced.segments.slice(start, i));
      const subLayers = traced.segmentLayers ? stitchSegments(traced.segmentLayers.slice(start, i)) : undefined;
      out.push({
        stops: stops.slice(start, i + 1),
        snappedStops: subSnapped,
        path: subPath.length >= 2 ? subPath : subSnapped,
        ...(subLayers && subLayers.length === subPath.length ? { layers: subLayers } : {}),
      });
    }
    start = i + 1;
  }
  return out;
}
