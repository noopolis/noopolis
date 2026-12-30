// Multi-line real-city transit stop clustering, solving and worker-to-page serialization for `transit.json`.
// Pure layout geometry (no three.js, no DOM).
import { finishSteps, type WorkSteps } from "../../../core/index.ts";
import type { CityMap } from "./city-map-data.ts";
import { settleStationEntrances } from "./city-entrance-settle.ts";
import { WALK_Y } from "./city-map-levels.ts";
import { projectOnSegment } from "./city-map-plane.ts";
import type { ResolvedTransitLine, ResolvedTransitNetwork } from "./city-transit-hubs.ts";
import { vehiclesPassingStops } from "./city-stop-ways.ts";
import { stopClearanceIndex, stopClearanceIndexInSteps, type PlacedStopBox } from "./city-stop-clearance.ts";
import { normalize2, placeStopOnMap, type PlacedStop } from "./city-stop-placement.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

export interface RealStopCluster {
  key: string;
  hubId: string;
  name: string;
  mode: "bus" | "tram" | "subway" | "train";
  terminal: boolean;
  lineId: string;
  stopId: string;
  placement: PlacedStop;
}

export interface RealTransitPlacement {
  stops: RealStopCluster[];
  /** Waiting rider poses `[x, y, z]` keyed by `serviceId -> stopId` (both forward and `-r` reverse stops). */
  stopPoses: Map<string, Map<string, Point3>>;
  /** Where each baked underground station's street stairwell is drawn, keyed by entrance id (see `settleStationEntrances`). */
  stationEntrances: Map<string, Point2>;
  /** The buses and trams that pass the stops, see `vehiclesPassingStops`. */
  passing: number[];
}

/** Plain-data representation sent from the compile worker to the main thread in `MapLayoutData`. */
export interface RealTransitPlacementData {
  cacheKey: string;
  stops: RealStopCluster[];
  stopPoses: Record<string, Record<string, Point3>>;
  stationEntrances: Record<string, Point2>;
  passing: number[];
}

function lineTangentAt(line: ResolvedTransitLine, target: Point2): Point2 | undefined {
  const pts = line.points;
  if (pts.length < 2) return undefined;
  let bestDist = Infinity, bestIdx = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const d = projectOnSegment(target, pts[i]!, pts[i + 1]!).distance;
    if (d < bestDist) { bestDist = d; bestIdx = i; }
  }
  const a = pts[bestIdx]!, b = pts[bestIdx + 1]!;
  return normalize2(b[0] - a[0], b[1] - a[1]);
}

export const realTransitCacheKey = (network: ResolvedTransitNetwork, scale: number): string =>
  `${scale}:${network.lines.map((l) => l.id).join(",")}`;

const realCache = new WeakMap<CityMap, Map<string, RealTransitPlacement>>();

/** Packs a solved `RealTransitPlacement` into plain JSON-cloneable data for worker-to-page transfer. */
export function packRealTransitStops(
  network: ResolvedTransitNetwork,
  scale: number,
  placement: RealTransitPlacement,
): RealTransitPlacementData {
  const stopPoses: Record<string, Record<string, Point3>> = {};
  for (const [serviceId, poses] of placement.stopPoses) {
    stopPoses[serviceId] = Object.fromEntries(poses);
  }
  return { cacheKey: realTransitCacheKey(network, scale), stops: placement.stops, stopPoses, stationEntrances: Object.fromEntries(placement.stationEntrances), passing: placement.passing };
}

/** Rebuilds `RealTransitPlacement` from worker-transferred data and seeds the thread cache. */
export function adoptRealTransitStops(map: CityMap, data: RealTransitPlacementData): RealTransitPlacement {
  const stopPoses = new Map<string, Map<string, Point3>>();
  for (const [serviceId, poses] of Object.entries(data.stopPoses)) {
    stopPoses.set(serviceId, new Map(Object.entries(poses)));
  }
  const result: RealTransitPlacement = { stops: data.stops, stopPoses, stationEntrances: new Map(Object.entries(data.stationEntrances)), passing: data.passing };
  stopClearanceIndex(map).noteVehicles(data.passing);
  let byKey = realCache.get(map);
  if (!byKey) realCache.set(map, (byKey = new Map()));
  byKey.set(data.cacheKey, result);
  return result;
}

/**
 * Deduplicates and solves clean sidewalk/island stop placements for every surface bus and tram stop
 * in a baked real-city transit network (`transit.json`), returning placed stops and waiting poses.
 * With `old` they stand where recordings of older builds have them.
 */
export function resolveRealTransitStops(
  map: CityMap,
  network: ResolvedTransitNetwork,
  scale: number,
  old = false,
): RealTransitPlacement {
  return finishSteps(resolveRealTransitStopsInSteps(map, network, scale, old));
}

/** Stepped version of `resolveRealTransitStops` yielding every few stops when solved outside the worker. */
export function* resolveRealTransitStopsInSteps(
  map: CityMap,
  network: ResolvedTransitNetwork,
  scale: number,
  old = false,
): WorkSteps<RealTransitPlacement> {
  const cacheKey = realTransitCacheKey(network, scale) + (old ? ":old" : "");
  const hit = realCache.get(map)?.get(cacheKey);
  if (hit) return hit;

  const clear = yield* stopClearanceIndexInSteps(map);
  yield;
  const passing = old ? [] : vehiclesPassingStops(map, network, scale);
  if (!old) clear.noteVehicles(passing);
  yield;

  interface RawCluster {
    key: string;
    hubId: string;
    name: string;
    mode: "bus" | "tram" | "subway";
    ride: Point2;
    tangent?: Point2 | undefined;
    terminal: boolean;
    lineIds: Set<string>;
    firstLineId: string;
    firstStopId: string;
    members: { serviceId: string; stopId: string; reverseId?: string }[];
  }

  const clusters: RawCluster[] = [];
  for (const line of network.lines) {
    const isSurfaceStop = !line.underground && (line.mode === "bus" || line.mode === "tram");
    const isSubwayEntrance = line.mode === "subway" && line.stops.some((s) => s.entrance !== undefined);
    if (!isSurfaceStop && !isSubwayEntrance) continue;
    const serviceId = `line-${line.id}`;
    const mode: "bus" | "tram" | "subway" = isSubwayEntrance ? "subway" : (line.mode as "bus" | "tram");
    for (let i = 0; i < line.stops.length; i++) {
      const stop = line.stops[i]!;
      if (stop.edge) continue;
      const ridePoint = mode === "subway" ? stop.entrance : stop.at;
      if (!ridePoint) continue;
      const hubId = line.hubIds[i]!;
      const terminal = i === 0 || i === line.stops.length - 1;
      const reverseId = i > 0 && i < line.stops.length - 1 ? `${stop.id}-r` : undefined;
      let match = clusters.find((c) => {
        if (c.mode !== mode) return false;
        if (mode === "subway" && c.hubId === hubId) return true;
        const dist = Math.hypot(c.ride[0] - ridePoint[0], c.ride[1] - ridePoint[1]);
        return dist <= 10 || (c.hubId === hubId && dist <= 16);
      });
      if (!match) {
        const key = `${mode}/${hubId}/${clusters.length}`;
        match = {
          key, hubId, name: stop.name, mode, ride: ridePoint,
          tangent: mode === "subway" ? undefined : lineTangentAt(line, ridePoint), terminal,
          lineIds: new Set([serviceId]), firstLineId: serviceId, firstStopId: stop.id,
          members: [],
        };
        clusters.push(match);
      } else {
        match.lineIds.add(serviceId);
        if (terminal) match.terminal = true;
      }
      match.members.push({ serviceId, stopId: stop.id, ...(reverseId && { reverseId }) });
    }
  }

  const ordered = [...clusters].sort((a, b) => {
    const aMajor = Number(a.terminal || a.lineIds.size >= 2);
    const bMajor = Number(b.terminal || b.lineIds.size >= 2);
    return bMajor - aMajor || a.key.localeCompare(b.key);
  });

  const placedBoxes: PlacedStopBox[] = [];
  const stops: RealStopCluster[] = [];
  const stopPoses = new Map<string, Map<string, Point3>>();

  for (let i = 0; i < ordered.length; i++) {
    if (i > 0 && i % 6 === 0) yield;
    const cluster = ordered[i]!;
    const preferShelter = cluster.terminal || cluster.lineIds.size >= 2;
    const id = `${preferShelter ? "@station/" : "@stop/"}${cluster.mode}/${cluster.key}`;
    const placed = placeStopOnMap(map, {
      id,
      mode: cluster.mode,
      ride: cluster.ride,
      tangent: cluster.tangent,
      preferShelter,
      scale,
      old,
      y: WALK_Y,
    }, placedBoxes);
    if (!placed) continue;

    const finalId = `${placed.form === "shelter" ? "@station/" : "@stop/"}${cluster.mode}/${cluster.key}`;
    placed.id = finalId;
    placed.box.id = finalId;
    placedBoxes.push(placed.box);
    stops.push({
      key: finalId,
      hubId: cluster.hubId,
      name: cluster.name,
      mode: cluster.mode,
      terminal: placed.form === "shelter",
      lineId: cluster.firstLineId,
      stopId: cluster.firstStopId,
      placement: placed,
    });
    const pose: Point3 = [placed.walkAt[0], WALK_Y, placed.walkAt[1]];
    for (const member of cluster.members) {
      let lineMap = stopPoses.get(member.serviceId);
      if (!lineMap) stopPoses.set(member.serviceId, (lineMap = new Map()));
      lineMap.set(member.stopId, pose);
      if (member.reverseId) lineMap.set(member.reverseId, pose);
    }
  }

  // Place real OSM underground Metro/RER station entrances on clear sidewalks and bind underground
  // stop waiting poses to the placed entrance walk spot so riders gather at the street-level portal.
  const entrances = network.entrances ?? [];
  if (entrances.length) {
    const clearance = stopClearanceIndex(map);
    const hubByName = new Map<string, string>();
    for (const hub of network.hubs) hubByName.set(hub.name.toLowerCase(), hub.id);
    const entrancePoseByHub = new Map<string, Point3>();

    for (let i = 0; i < entrances.length; i++) {
      if (i > 0 && i % 6 === 0) yield;
      const entrance = entrances[i]!;
      const nearRoad = clearance.nearestRoad(entrance.at[0], entrance.at[1]);
      const id = `@station/${entrance.mode}/${entrance.id}`;
      const placed = placeStopOnMap(map, {
        id,
        mode: entrance.mode,
        ride: entrance.at,
        ...(nearRoad && { tangent: nearRoad.tangent, preferredSide: [entrance.at[0] - nearRoad.foot[0], entrance.at[1] - nearRoad.foot[1]] }),
        preferredForm: "entrance",
        preferShelter: false,
        scale,
        old,
        y: WALK_Y,
      }, placedBoxes);
      if (!placed) continue;

      const finalId = `${placed.form === "entrance" ? "@station/" : "@stop/"}${entrance.mode}/${entrance.id}`;
      placed.id = finalId;
      placed.box.id = finalId;
      placedBoxes.push(placed.box);
      const hubId = hubByName.get(entrance.name.toLowerCase()) ?? `hub-${entrance.id}`;
      stops.push({
        key: finalId,
        hubId,
        name: entrance.label ? `${entrance.name} (${entrance.label})` : entrance.name,
        mode: entrance.mode,
        terminal: placed.form === "entrance",
        lineId: `entrance-${entrance.mode}`,
        stopId: entrance.id,
        placement: placed,
      });
      if (!entrancePoseByHub.has(hubId)) {
        entrancePoseByHub.set(hubId, [placed.walkAt[0], WALK_Y, placed.walkAt[1]]);
      }
    }

    // Bind every underground stop on subway/train lines to its station's placed sidewalk entrance.
    for (const line of network.lines) {
      if (line.mode !== "subway" && line.mode !== "train") continue;
      const serviceId = `line-${line.id}`;
      for (let i = 0; i < line.stops.length; i++) {
        const stop = line.stops[i]!;
        const hubId = line.hubIds[i]!;
        const pose = entrancePoseByHub.get(hubId);
        if (!pose) continue;
        // Skip surface and elevated lines without negative-layer tunnel segments (e.g. elevated Stadtbahn viaducts).
        if (!line.underground) {
          if (!line.layers?.length) continue;
          let bestD = Infinity, bestL = 0;
          for (let p = 0; p < line.points.length; p++) {
            const d = Math.hypot(line.points[p]![0] - stop.at[0], line.points[p]![1] - stop.at[1]);
            if (d < bestD) { bestD = d; bestL = line.layers[p] ?? 0; }
          }
          if (bestL >= 0) continue;
        }
        let lineMap = stopPoses.get(serviceId);
        if (!lineMap) stopPoses.set(serviceId, (lineMap = new Map()));
        lineMap.set(stop.id, pose);
        if (i > 0 && i < line.stops.length - 1) lineMap.set(`${stop.id}-r`, pose);
      }
    }
  }

  yield;
  const stationEntrances = yield* settleStationEntrances(map, (network.stations ?? []).flatMap((station) => station.entrances), placedBoxes);
  const result: RealTransitPlacement = { stops, stopPoses, stationEntrances, passing };
  let byKey = realCache.get(map);
  if (!byKey) realCache.set(map, (byKey = new Map()));
  byKey.set(cacheKey, result);
  return result;
}
