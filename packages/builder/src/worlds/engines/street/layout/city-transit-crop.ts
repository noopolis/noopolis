// Clips baked real-city public transport lines and entrances to a cropped area polygon so nothing outside the piece
// is simulated or routed, while trains, trams and buses enter and leave cleanly at the polygon boundary.
// Pure layout geometry (no DOM, no three.js).
import {
  boxesOverlap, clipLineWithLayers, isConvexRing, orientRing, pointInBox, type ClippedRun,
} from "./city-map-clip.ts";
import { boxOf } from "./city-map-data.ts";
import type { CroppedMapMeta } from "./city-map-crop.ts";
import { TRACK_Y } from "./city-map-levels.ts";
import { pointInRing, projectOnSegment } from "./city-map-plane.ts";
import type { RailElevationModel } from "./city-transit-elevation-model.ts";
import type {
  DecodedTransitEntrance, DecodedTransitLine, DecodedTransitStop, DecodedUndergroundStation,
} from "./city-transit-format.ts";
import type { Point2 } from "./street-path-types.ts";

// Minimum distance (in scene units, ~19 m) from a terminal stop to the clipped run's boundary end to add an edge portal.
const EDGE_PORTAL_MARGIN = 8;
// Minimum clipped run length (~24 m) to consider a line as meaningfully crossing the cropped area.
const MIN_RUN_LENGTH = 10;
// Maximum distance (~60 m) from a clipped polyline run to associate an in-area stop with that run.
const STOP_RUN_REACH = 25;

function polylineLength(points: readonly Point2[]): number {
  let len = 0;
  for (let i = 1; i < points.length; i++) {
    len += Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]);
  }
  return len;
}

function projectAlongRun(points: readonly Point2[], target: Point2): { along: number; distance: number } {
  let cum = 0, bestAlong = 0, bestDist = Infinity;
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i]!, b = points[i + 1]!;
    const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const hit = projectOnSegment(target, a, b);
    if (hit.distance < bestDist) {
      bestDist = hit.distance;
      bestAlong = cum + hit.t * segLen;
    }
    cum += segLen;
  }
  return { along: bestAlong, distance: bestDist };
}

function clipSingleLine(
  line: DecodedTransitLine,
  outline: readonly Point2[],
  bounds: readonly [number, number, number, number],
  convex: boolean,
): DecodedTransitLine | null {
  if (line.points.length < 2) return null;
  if (!boxesOverlap(boxOf(line.points), [bounds[0], bounds[1], bounds[2], bounds[3]])) return null;
  const runs = clipLineWithLayers(line.points, outline, line.layers, convex)
    .map((run) => ({ run, length: polylineLength(run.points) }))
    .filter((item) => item.length >= MIN_RUN_LENGTH);
  if (!runs.length) return null;

  const insideStops = line.stops.filter((s) => pointInBox(s.at, [bounds[0], bounds[1], bounds[2], bounds[3]]) && pointInRing(s.at, outline));
  if (!insideStops.length) return null;

  let best: { run: ClippedRun; length: number; matched: { stop: DecodedTransitStop; along: number }[] } | undefined;
  for (const cand of runs) {
    const matched = insideStops
      .map((stop) => ({ stop, ...projectAlongRun(cand.run.points, stop.at) }))
      .filter((m) => runs.length === 1 || m.distance <= STOP_RUN_REACH)
      .sort((a, b) => a.along - b.along);
    if (!matched.length) continue;
    if (!best || matched.length > best.matched.length || (matched.length === best.matched.length && cand.length > best.length)) {
      best = { ...cand, matched };
    }
  }
  if (!best) return null;

  const box: [number, number, number, number] = [bounds[0], bounds[1], bounds[2], bounds[3]];
  const stops: DecodedTransitStop[] = best.matched.map(({ stop }) => {
    const keepEntrance = stop.entrance && pointInBox(stop.entrance, box) && pointInRing(stop.entrance, outline);
    return {
      id: stop.id,
      name: stop.name,
      at: stop.at,
      ...(keepEntrance ? { entrance: stop.entrance } : {}),
      ...(stop.dwellSeconds !== undefined ? { dwellSeconds: stop.dwellSeconds } : {}),
    };
  });

  const firstAlong = best.matched[0]!.along;
  const lastAlong = best.matched.at(-1)!.along;
  const edgeThreshold = stops.length === 1 ? 2 : EDGE_PORTAL_MARGIN;
  if (firstAlong > edgeThreshold) {
    stops.unshift({
      id: `${line.id}-edge-in`,
      name: `${line.name} edge`,
      at: [best.run.points[0]![0], best.run.points[0]![1]],
      dwellSeconds: 1,
      edge: true,
    });
  }
  if (best.length - lastAlong > edgeThreshold) {
    const end = best.run.points.at(-1)!;
    stops.push({
      id: `${line.id}-edge-out`,
      name: `${line.name} edge`,
      at: [end[0], end[1]],
      dwellSeconds: 1,
      edge: true,
    });
  }
  if (stops.length < 2) return null;

  return {
    ...line,
    points: best.run.points,
    ...(best.run.layers ? { layers: best.run.layers } : {}),
    stops,
  };
}

/** Clips a city's active transit lines, entrances and underground stations to `clipRing`. */
export function clipTransitToArea(
  lines: readonly DecodedTransitLine[],
  entrances: readonly DecodedTransitEntrance[] | undefined,
  clipRing: readonly Point2[],
  stations?: readonly DecodedUndergroundStation[],
): {
  lines: DecodedTransitLine[];
  entrances: DecodedTransitEntrance[] | undefined;
  stations: DecodedUndergroundStation[] | undefined;
} {
  const outline = orientRing(clipRing, true);
  const convex = isConvexRing(outline);
  const bounds = boxOf(outline);
  const clippedLines: DecodedTransitLine[] = [];
  for (const line of lines) {
    const clipped = clipSingleLine(line, outline, bounds, convex);
    if (clipped) clippedLines.push(clipped);
  }
  const clippedEntrances = entrances?.filter((e) => pointInBox(e.at, bounds) && pointInRing(e.at, outline));
  const clippedStations = stations
    ?.filter((s) => pointInBox(s.center, bounds) && pointInRing(s.center, outline))
    .map((s) => ({
      ...s,
      entrances: s.entrances.filter((e) => pointInBox(e.at, bounds) && pointInRing(e.at, outline)),
    }));
  return {
    lines: clippedLines,
    entrances: clippedEntrances?.length ? clippedEntrances : undefined,
    stations: clippedStations?.length ? clippedStations : undefined,
  };
}

/** Delegates a cropped map's rail elevation queries to its parent full-city model so viaducts keep true heights at edges. */
export function croppedRailElevation(crop: CroppedMapMeta, parent: RailElevationModel): RailElevationModel {
  const railSrc = crop.railSourceIndex, bldgSrc = crop.buildingSourceIndex;
  return {
    hasElevated: parent.hasElevated && railSrc.some((orig) => parent.isElevatedRail(orig)),
    maxTrackY: parent.maxTrackY,
    isElevatedRail: (i) => { const orig = railSrc[i]; return orig !== undefined && parent.isElevatedRail(orig); },
    isRampRail: (i) => { const orig = railSrc[i]; return orig !== undefined && parent.isRampRail(orig); },
    isElevatedPoint: parent.isElevatedPoint,
    hasOtherElevatedRail: (x, z, reach, exclude) => parent.hasOtherElevatedRail(x, z, reach, railSrc[exclude] ?? -1),
    elevatedYAt: parent.elevatedYAt,
    nearestRailY: parent.nearestRailY,
    trackYAt: parent.trackYAt,
    railYAt: (i, x, z) => { const orig = railSrc[i]; return orig !== undefined ? parent.railYAt(orig, x, z) : TRACK_Y; },
    railYAtArc: (i, _arc, x, z) => { const orig = railSrc[i]; return orig !== undefined ? parent.railYAt(orig, x, z) : TRACK_Y; },
    platformYAt: parent.platformYAt,
    inLandmarkDeck: parent.inLandmarkDeck,
    buildingCap: (i) => { const orig = bldgSrc[i]; return orig !== undefined ? parent.buildingCap(orig) : undefined; },
  };
}
