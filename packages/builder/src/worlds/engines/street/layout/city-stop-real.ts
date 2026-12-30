// Multi-line real-city transit stop clustering, solving and worker-to-page serialization for `transit.json`.
// Pure layout geometry (no three.js, no DOM).
import { finishSteps, type WorkSteps } from "../../../core/index.ts";
import type { CityMap } from "./city-map-data.ts";
import { settleStationEntrances } from "./city-entrance-settle.ts";
import { WALK_Y } from "./city-map-levels.ts";
import type { ResolvedTransitNetwork } from "./city-transit-hubs.ts";
import { vehiclesPassingStops } from "./city-stop-ways.ts";
import { stopClearanceIndex, stopClearanceIndexInSteps, type PlacedStopBox } from "./city-stop-clearance.ts";
import { placeStopOnMap } from "./city-stop-placement.ts";
import {
  bindUndergroundEntrances, collectStopClusters, realTransitCacheKey, unpackBakedStops,
  type RealStopCluster, type RealTransitPlacement,
} from "./city-stop-baked.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

export { realTransitCacheKey, type RealStopCluster, type RealTransitPlacement };

/** Plain-data representation sent from the compile worker to the main thread in `MapLayoutData`. */
export interface RealTransitPlacementData {
  cacheKey: string;
  stops: RealStopCluster[];
  stopPoses: Record<string, Record<string, Point3>>;
  stationEntrances: Record<string, Point2>;
}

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
  return {
    cacheKey: realTransitCacheKey(network, scale),
    stops: placement.stops,
    stopPoses,
    stationEntrances: Object.fromEntries(placement.stationEntrances),
  };
}

/** Rebuilds `RealTransitPlacement` from worker-transferred data and seeds the thread cache. */
export function adoptRealTransitStops(map: CityMap, data: RealTransitPlacementData): RealTransitPlacement {
  const stopPoses = new Map<string, Map<string, Point3>>();
  for (const [serviceId, poses] of Object.entries(data.stopPoses)) {
    stopPoses.set(serviceId, new Map(Object.entries(poses)));
  }
  const result: RealTransitPlacement = {
    stops: data.stops,
    stopPoses,
    stationEntrances: new Map(Object.entries(data.stationEntrances)),
  };
  let byKey = realCache.get(map);
  if (!byKey) realCache.set(map, (byKey = new Map()));
  byKey.set(data.cacheKey, result);
  return result;
}

/**
 * Deduplicates and solves clean sidewalk/island stop placements for every surface bus and tram stop
 * in a baked real-city transit network (`transit.json`), returning placed stops and waiting poses.
 * With `old` they stand where recordings of older builds have them; `fresh` skips baked stop placements.
 */
export function resolveRealTransitStops(
  map: CityMap,
  network: ResolvedTransitNetwork,
  scale: number,
  old = false,
  fresh = false,
): RealTransitPlacement {
  return finishSteps(resolveRealTransitStopsInSteps(map, network, scale, old, fresh));
}

/** Stepped version of `resolveRealTransitStops` yielding every few stops when solved outside the worker. */
export function* resolveRealTransitStopsInSteps(
  map: CityMap,
  network: ResolvedTransitNetwork,
  scale: number,
  old = false,
  fresh = false,
): WorkSteps<RealTransitPlacement> {
  const cacheKey = realTransitCacheKey(network, scale) + (old ? ":old" : "");
  if (!fresh) {
    const hit = realCache.get(map)?.get(cacheKey);
    if (hit) return hit;
  }

  const ordered = collectStopClusters(network);
  if (!old && !fresh) {
    const baked = unpackBakedStops(map, network, scale, ordered);
    if (baked) {
      let byKey = realCache.get(map);
      if (!byKey) realCache.set(map, (byKey = new Map()));
      byKey.set(cacheKey, baked);
      return baked;
    }
  }

  const clear = yield* stopClearanceIndexInSteps(map);
  yield;
  if (!old) clear.noteVehicles(vehiclesPassingStops(map, network, scale));
  yield;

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

    bindUndergroundEntrances(network, entrancePoseByHub, stopPoses);
  }

  yield;
  const stationEntrances = yield* settleStationEntrances(map, (network.stations ?? []).flatMap((station) => station.entrances), placedBoxes);
  const result: RealTransitPlacement = { stops, stopPoses, stationEntrances };
  if (!fresh) {
    let byKey = realCache.get(map);
    if (!byKey) realCache.set(map, (byKey = new Map()));
    byKey.set(cacheKey, result);
  }
  return result;
}
