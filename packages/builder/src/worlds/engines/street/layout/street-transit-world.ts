import { authoredPublicServices, authoredStreetTraffic, authoredTransportBodies, effectivePublicTransport, lineTuning, projectBehavior,
  readPublicTransport } from "@noopolis/model";
import type { PublicTransport, Society } from "@noopolis/model";
import { inFootprint, type StreetNode } from "../../../shared/layout/index.ts";
import { createStreetRouter } from "./street-paths.ts";
import type { Point2, Point3 } from "./street-path-types.ts";
import { frontageObstacles, furnishPlacedStop, furnishStop, furnishTrack } from "./street-transit-furniture.ts";
import { finishSteps, type WorkSteps, behaviors } from "../../../core/index.ts";
import { cityMapFor } from "./city-map-crop.ts";
import { stopClearanceIndexInSteps, type PlacedStopBox, type StopForm } from "./city-stop-clearance.ts";
import { placeStopOnMap, type PlacedStop } from "./city-stop-placement.ts";
import { resolveRailPlatformPose } from "./city-rail-platform-pose.ts";
import { stationTracks } from "./city-station-tracks.ts";
import { resolveRealTransitStopsInSteps, type RealTransitPlacement } from "./city-stop-real.ts";
import { busDispatches, busFleet, railDispatches } from "./street-transit-fleet.ts";
import type { TransitLine, TransitMode } from "./street-transit-fleet.ts";
import type { TransitLineRecord } from "./street-router-types.ts";
import type { RouterCity } from "./street-scene.ts";
import { networkSurface, type StreetDressing } from "./street-dressing.ts";
import type { StreetScene, StreetTransit, TransitStation } from "./street-scene.ts";
import { resolveCityTransit } from "./city-transit-hubs.ts";
import { viaductProfile } from "./city-transit-elevation.ts";
import { PLATFORM_OVER_TRACK, RAIL_Y, TRACK_Y, WALK_Y } from "./city-map-levels.ts";
import type { SessionTransitHubMeta, SessionTransitLineMeta } from "./city-transit-format.ts";
import { drawStreetEntrance } from "./underground-station-shell.ts";

// A physical stop a line serves, with the sign or platform the furniture stands at.
type Physical = { id: string; walk: Point3; ride: Point3 };
type Visit = { id: string; physical: Physical };
export type TransitCity = RouterCity & Partial<Pick<StreetScene, "regions" | "streetRouter" | "mapCity" | "mapArea">>;

const rail = (mode: string | undefined): boolean =>
  mode === "train" || mode === "tram" || mode === "rail" || mode === "subway";
export const publicMode = (mode: string | undefined): mode is string =>
  mode === "bus" || mode === "ferry" || rail(mode);
const nameOf = (mode: string): string => mode.charAt(0).toUpperCase() + mode.slice(1);
const transitMode = (mode: string): TransitMode | undefined => mode === "bus" || mode === "train" || mode === "tram" ? mode : undefined;

// The first pose of an authored stop: [tick, x, y, z, heading].
function firstPose(visit: unknown): unknown[] | undefined {
  const path = visit && typeof visit === "object" && "path" in visit ? visit.path : undefined;
  const first: unknown = Array.isArray(path) ? path[0] : undefined;
  return Array.isArray(first) ? first : undefined;
}

// Place furniture in the final world coordinates, after regional cities have
// been composed. Importing an authored timetable never creates another line.
export function furnishTransit<C extends TransitCity>(city: C, project: Society, dressing?: StreetDressing): C {
  return finishSteps(furnishTransitInSteps(city, project, dressing));
}

/** Stepped version of `furnishTransit` that yields between stop batches so real cities stay under the 50 ms task budget. */
export function* furnishTransitInSteps<C extends TransitCity>(
  city: C,
  project: Society,
  dressing?: StreetDressing,
  preResolvedReal?: RealTransitPlacement,
  prePlacedLegacy?: Readonly<Record<string, PlacedStop>>,
  oldStops = false,
): WorkSteps<C> {
  const source = authoredPublicServices(project), selected = readPublicTransport(project);
  const scheme = effectivePublicTransport(project), network = city.streetPaths;
  const stops = new Map<string, { physical: Physical; id: string; mode: string; name: string; main: boolean; code: string }>();
  const stations = new Map<string, TransitStation>(), names = new Map<string, Map<string, string>>(),
    physicalStops = new Map<string, Map<string, string>>(), managed = new Set<string>();
  const transit: StreetTransit = city.transit = { stations, names, physicalStops, managed, explicit: !!selected, modes: new Set<string>(),
    odometer: !selected || authoredStreetTraffic(project) };
  // Real baked city transit lines replace synthetic district bus/rail circuits.
  const realNetwork = source ? undefined : resolveCityTransit(project);
  if (realNetwork?.lines.length) {
    if (network) { city.streetRouter = createStreetRouter(city); yield; }
    const scale = city.residentScale ?? 1;
    const map = city.mapCity ? cityMapFor(city.mapCity, city.mapArea) : undefined;
    const placedReal = preResolvedReal ?? (map ? yield* resolveRealTransitStopsInSteps(map, realNetwork, scale, oldStops) : undefined);
    const lines = new Map<string, SessionTransitLineMeta>();
    const hubs = new Map<string, SessionTransitHubMeta>();
    const stopPoses = new Map<string, Map<string, Point3>>();
    const obstacleStopPoses = new Map<string, Map<string, Point3>>();
    const edgeStops = new Map<string, Set<string>>();
    transit.lines = lines;
    transit.hubs = hubs;
    transit.stopPoses = stopPoses;
    transit.obstacleStopPoses = obstacleStopPoses;
    transit.odometer = false;
    for (const hub of realNetwork.hubs) {
      hubs.set(hub.id, { name: hub.name, at: [hub.at[0], WALK_Y, hub.at[1]] });
    }
    for (const line of realNetwork.lines) {
      const serviceId = `line-${line.id}`;
      transit.modes.add(line.mode);
      managed.add(line.mode);
      lines.set(serviceId, {
        id: line.id, ref: line.ref, name: line.name, mode: line.mode, colour: line.colour,
        vehicleModel: line.vehicleModel, capacity: line.capacity, ...(line.underground ? { underground: true } : {}),
      });
      const labels = new Map<string, string>();
      const poses = new Map<string, Point3>();
      const obstaclePoses = new Map<string, Point3>();
      const placedLinePoses = placedReal?.stopPoses.get(serviceId);
      const needsViaduct = !line.underground && (line.mode === "train" || line.mode === "subway") && line.stops.some((s) => !placedLinePoses?.has(s.id));
      if (needsViaduct) yield;
      const viaduct = needsViaduct ? viaductProfile(realNetwork.cityId, line, TRACK_Y, -2.2) : undefined;
      if (viaduct) yield;
      const stopYAt = (at: Point2): number => {
        const trackY = viaduct?.heightAt(at);
        return trackY !== undefined && trackY > TRACK_Y + 0.5 ? trackY + PLATFORM_OVER_TRACK : WALK_Y;
      };
      const isSurfaceRail = !line.underground && (line.mode === "train" || line.mode === "subway");
      const tracks = isSurfaceRail ? stationTracks(realNetwork.cityId, line) : undefined;
      const edgeIds = new Set<string>();
      for (let i = 0; i < line.stops.length; i++) {
        const stop = line.stops[i]!;
        if (stop.edge) edgeIds.add(stop.id);
        const rawPose: Point3 = [stop.at[0], stopYAt(stop.at), stop.at[1]];
        const placedPose = placedLinePoses?.get(stop.id);
        const pose: Point3 = placedPose ?? (
          isSurfaceRail && !stop.edge
            ? resolveRailPlatformPose(map, stop.at, rawPose[1], line.points)
            : rawPose
        );
        const obstaclePose: Point3 = placedPose ?? rawPose;
        labels.set(stop.id, stop.name);
        poses.set(stop.id, pose);
        obstaclePoses.set(stop.id, obstaclePose);
        if (i > 0 && i < line.stops.length - 1) {
          const revId = `${stop.id}-r`;
          if (stop.edge) edgeIds.add(revId);
          labels.set(revId, stop.name);
          const back = stop.edge ? undefined : tracks?.stops[i];
          poses.set(revId, placedLinePoses?.get(revId) ?? (back ? resolveRailPlatformPose(map, back, stopYAt(back), line.points) : pose));
          obstaclePoses.set(revId, placedLinePoses?.get(revId) ?? obstaclePose);
        }
      }
      if (edgeIds.size) edgeStops.set(serviceId, edgeIds);
      names.set(serviceId, labels);
      stopPoses.set(serviceId, poses);
      obstacleStopPoses.set(serviceId, obstaclePoses);
      // Heavy rail and ferry terminals have mapped platforms/quays rather than street shelters; keep their finder entry.
      const terminal = line.stops.find((s) => !s.edge) ?? line.stops[0];
      if (terminal && !line.underground && (!placedReal || (line.mode !== "bus" && line.mode !== "tram"))) {
        const at: Point3 = [terminal.at[0], stopYAt(terminal.at), terminal.at[1]];
        const key = `@station/${line.mode}/${serviceId}`;
        stations.set(key, { at, walk: at, ride: at, name: terminal.name, mode: line.mode, terminal: true, id: key, stop: terminal.id, line: serviceId });
      }
    }
    if (edgeStops.size) transit.edgeStops = edgeStops;
    yield;
    const bakedStations = realNetwork.stations ?? [];
    const bakedEntrances = bakedStations.flatMap((s) => s.entrances.map((e) => e.at));
    const nearBakedEntrance = (at: Point2): boolean =>
      bakedEntrances.some((p) => Math.hypot(p[0] - at[0], p[1] - at[1]) <= 6);
    const inSolidBuilding = (pt: Point2): boolean => !!map?.buildings.some((b) =>
      !b.hidden && !b.shed && pt[0] >= b.box[0] && pt[0] <= b.box[1] && pt[1] >= b.box[2] && pt[1] <= b.box[3]
      && inFootprint([pt[0], pt[1]], b.rings));
    const cityPortalEntrances: Point2[] = realNetwork.cityId === "buenos-aires-almagro"
      ? (realNetwork.entrances ?? []).map((e) => e.at).filter((p) => !inSolidBuilding(p))
      : realNetwork.cityId === "new-york"
        ? realNetwork.lines.filter((l) => l.mode === "subway")
            .flatMap((l) => l.stops.filter((s) => !s.edge && s.entrance && !inSolidBuilding(s.entrance)).map((s) => s.entrance!))
        : [];
    const nearCityPortal = (at: Point2): boolean =>
      cityPortalEntrances.some((p) => Math.hypot(p[0] - at[0], p[1] - at[1]) <= 3.0);
    const clusters = placedReal?.stops ?? [];
    for (let i = 0; i < clusters.length; i++) {
      if (i > 0 && i % 3 === 0) yield;
      const cluster = clusters[i]!;
      const { placement } = cluster;
      // Avoid double-drawing generic subway entrance boxes on top of mapped underground station entrances.
      if (cluster.mode === "subway" && nearBakedEntrance(placement.ride)) continue;
      const walk: Point3 = [placement.walkAt[0], WALK_Y, placement.walkAt[1]];
      const ride: Point3 = [placement.ride[0], cluster.mode === "tram" ? RAIL_Y : WALK_Y, placement.ride[1]];
      // When a city-authentic station entrance portal stands here (NYC MTA / BA Subte), omit the colliding generic pole/box.
      if (cluster.mode === "subway" && (nearCityPortal(placement.center) || nearCityPortal(placement.ride))) {
        const at: Point3 = [placement.center[0], WALK_Y + 1.5, placement.center[1]];
        stations.set(cluster.key, { at, walk, ride, name: cluster.name, mode: cluster.mode, terminal: cluster.terminal, id: cluster.key, stop: cluster.stopId, line: cluster.lineId });
        continue;
      }
      const anchors = furnishPlacedStop(city.mesh, placement.center, placement.facing, walk, ride, cluster.mode, placement.form, scale, cluster.key, dressing);
      stations.set(cluster.key, { ...anchors, name: cluster.name, mode: cluster.mode, terminal: cluster.terminal, id: cluster.key, stop: cluster.stopId, line: cluster.lineId });
    }
    // Draw every mapped street-level entrance of baked underground stations at its OSM coordinate, or the nearest clear
    // spot when the stairwell would sit on a track, tree or wall there, so entrances are visible in the closed street
    // view and clicking any entrance opens the underground cutaway.
    for (const station of bakedStations) {
      const accent = station.signAccent ?? "#005aa0";
      for (const ent of station.entrances) {
        const key = `@station/subway/${ent.id}`;
        const mouth = placedReal?.stationEntrances.get(ent.id) ?? ent.at;
        drawStreetEntrance(city.mesh, { ...ent, at: mouth }, accent, key);
        const walk: Point3 = [mouth[0], WALK_Y, mouth[1]];
        const at: Point3 = [mouth[0], WALK_Y + 1.5, mouth[1]];
        const label = ent.ref ? `${station.name} (${ent.ref})` : station.name;
        stations.set(key, { at, walk, ride: walk, name: label, mode: "subway", terminal: true, id: key, stop: ent.id, line: `underground-${station.id}` });
      }
    }
    return city;
  }
  if (!network || (!network.stops.bus?.length && !network.stops.rail?.length)) return city;
  const scale = city.residentScale ?? 1, railAreas = new Map<Point3, string>(), nativeBodies = authoredTransportBodies(project);
  const installed: PublicTransport = selected ? { ...(authoredStreetTraffic(project) && { rail:{ mode:"train" } }), ...selected }
    : { ...(source === undefined && city.regions ? { buses:{} } : {}), ...scheme };
  const router = city.streetRouter = createStreetRouter(city);
  function place(id: string, mode: string, visits: Visit[], terminal: unknown): void {
    if (!visits.length) return;
    transit.modes.add(mode);
    const labels = new Map<string, string>(), ids = new Map<string, string>(), order = new Map<string, number>();
    names.set(id, labels); physicalStops.set(id, ids);
    for (const visit of visits) {
      const physical = visit.physical;
      const number = order.get(physical.id) ?? order.size + 1;
      order.set(physical.id, number);
      ids.set(visit.id,physical.id);
      const main = visit.id === terminal, code = mode + "/" + physical.id;
      const name = main ? nameOf(mode) + " station" : (mode === "bus" ? "Stop " : "Platform ") + number;
      labels.set(visit.id, name);
      const old = stops.get(code);
      if (!old || main) stops.set(code,{ physical, id, mode, name, main, code });
      if (rail(mode)) railAreas.set(physical.ride,mode);
    }
  }
  const declarations = Object.entries(source || {});
  for (const [id, line] of declarations) {
    const mode = line.mode === "rail" ? "train" : line.mode;
    const declared: unknown = line.stops;
    if (!publicMode(mode) || !Array.isArray(declared)) continue;
    const signed = network.stops[mode === "bus" ? "bus" : "rail"] ?? [];
    transit.modes.add(mode); managed.add(mode);
    if (rail(mode)) transit.odometer = false;
    const visits: Visit[] = [];
    for (const visit of declared as unknown[]) {
      const at = firstPose(visit);
      const visitId: unknown = visit && typeof visit === "object" && "id" in visit ? visit.id : undefined;
      // Stop ids may be renamed or reversed. The actual Simfile body must
      // stop on the same street or track as the sign, within export precision.
      const physical = at && signed.find(s => s.ride.every((v,i) => Math.abs(v-Number(at[i+1])) < .001));
      if (physical && typeof visitId === "string") visits.push({ id:visitId, physical });
    }
    place(id,mode,visits,line.terminal);
  }
  const modes: string[] = [];
  if (installed.rail?.mode) modes.push(installed.rail.mode);
  if (installed.buses) modes.push("bus");
  for (const mode of modes) {
    if (declarations.some(([,line]) => mode === "bus" ? line.mode === mode : rail(line.mode))) continue;
    const all = mode === "bus" ? router.busLines : router.railLines;
    // The fleet planners hand back the lines they were given.
    const original = (line: TransitLine): TransitLineRecord[] => all.filter(candidate => candidate === line);
    let routes: Iterable<TransitLineRecord> = all;
    const fleetMode = transitMode(mode);
    if (mode === "bus" && selected?.buses) {
      const dispatches = busDispatches(all,scale,nativeBodies);
      const fleet = lineTuning(projectBehavior(project, behaviors.preset), "bus").fleet;
      routes = new Set(dispatches.slice(0,busFleet(all,dispatches.length,selected.buses.count,fleet)).flatMap(s => original(s.line)));
    } else if (rail(mode) && selected?.rail && fleetMode) {
      const starts = railDispatches(all,fleetMode,scale,nativeBodies) || [];
      nativeBodies.push(...starts.map(entry => entry.body));
      routes = starts.flatMap(entry => original(entry.line));
      transit.odometer = false;
    }
    for (const line of routes) {
      const visits: Visit[] = line.stops.map(stop => ({ id:stop.id, physical:{ ...stop, id:stop.physicalId || stop.id } }));
      place(line.id, mode, visits, (mode === "bus" ? selected?.buses : selected?.rail) && line.terminal);
      if (selected || mode === "bus") managed.add(mode);
    }
  }
  const map = city.mapCity ? cityMapFor(city.mapCity, city.mapArea) : undefined;
  const sortedStops = [...stops.values()].sort((a, b) => Number(b.main) - Number(a.main));
  const needsSolve = !!map && sortedStops.some((s) => !prePlacedLegacy?.[s.physical.id]);
  if (map && needsSolve) { yield; yield* stopClearanceIndexInSteps(map); yield; }
  const occupied = map ? undefined : frontageObstacles(city);
  const placedBoxes: PlacedStopBox[] = [];
  for (const { physical, id, mode, name, main, code } of sortedStops) {
    const key = (main ? "@station/" : "@stop/") + code;
    if (map) {
      const stopMode = mode === "bus" ? "bus" : mode === "tram" ? "tram" : "train";
      const pre = prePlacedLegacy?.[physical.id];
      if (pre) {
        placedBoxes.push(pre.box);
        const form: StopForm = main ? pre.form : pre.form === "shelter" ? (stopMode === "bus" ? "pole" : "platform") : pre.form;
        const walk: Point3 = [pre.walkAt[0], physical.walk[1], pre.walkAt[1]];
        const anchors = furnishPlacedStop(city.mesh, pre.center, pre.facing, walk, physical.ride, mode, form, scale, key, dressing);
        stations.set(key, { ...anchors, name, mode, terminal: main, id: key, stop: physical.id, line: id });
        continue;
      }
      yield;
      const placed = placeStopOnMap(map, {
        id: key,
        mode: stopMode,
        ride: [physical.ride[0], physical.ride[2]],
        preferredSide: [physical.walk[0] - physical.ride[0], physical.walk[2] - physical.ride[2]],
        preferredWalk: [physical.walk[0], physical.walk[2]],
        preferShelter: main,
        scale,
        y: physical.walk[1],
      }, placedBoxes);
      if (placed) {
        placedBoxes.push(placed.box);
        const walk: Point3 = [placed.walkAt[0], physical.walk[1], placed.walkAt[1]];
        const anchors = furnishPlacedStop(city.mesh, placed.center, placed.facing, walk, physical.ride, mode, placed.form, scale, key, dressing);
        stations.set(key, { ...anchors, name, mode, terminal: main, id: key, stop: physical.id, line: id });
      }
      continue;
    }
    const anchors = furnishStop(city.mesh,physical,mode,main,scale,key,occupied!,dressing);
    if (anchors) {
      stations.set(key,{ ...anchors, name, mode, terminal:main, id:key, stop:physical.id, line:id });
      occupied!.reserve(key);
    }
  }
  // A regional scene may have separate, disconnected track systems. Only a
  // corridor containing an installed platform receives rails and a track bed.
  const track = network.track, marked = new Set<StreetNode>();
  for (const [point,mode] of railAreas) {
    const node = track.nodeAt(point);
    if (!node || marked.has(node)) continue;
    const component = new Set([node]), queue = [node];
    for (const at of queue) for (const next of at.out.keys()) {
      if (!component.has(next)) { component.add(next); queue.push(next); }
    }
    for (const at of component) marked.add(at);
    furnishTrack(city.mesh,track.edges.filter(e => { const from = track.nodeAt(e.from); return !!from && component.has(from); }),mode,scale,
      networkSurface(dressing, "rail", false));
  }
  return city;
}
