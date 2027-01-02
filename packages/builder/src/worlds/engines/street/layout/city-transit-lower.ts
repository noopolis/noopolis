// Lowers baked real-city public transport lines into Simfile 0.2 services, bodies, station hub places
// and directed ride routes so residents and population cohorts ride real lines through the route planner.
import { CITY_UNIT, ownChoice, type Society } from "@noopolis/model";
import { cityMapFor } from "./city-map-crop.ts";
import { PLATFORM_OVER_TRACK, RAIL_Y, ROAD_Y, TRACK_Y, WALK_Y } from "./city-map-levels.ts";
import { waterLevel } from "./city-canal-level.ts";
import { resolveRailPlatformPose } from "./city-rail-platform-pose.ts";
import { resolveRealTransitStops } from "./city-stop-real.ts";
import type { SessionTransitHubMeta, SessionTransitLineMeta } from "./city-transit-format.ts";
import {
  buildCourse, hubLineCounts, isDenseTransitNetwork, offsetPolyline, resolveCityTransit, routedHubIds, routedStopIndices,
  sliceLineSegments, type ResolvedTransitLine, type ResolvedTransitNetwork,
} from "./city-transit-hubs.ts";
import { viaductProfile } from "./city-transit-elevation.ts";
import { stitchCircuitPaths, validTransitCircuit } from "./city-transit-stitch.ts";
import { RAIL_OFFSET, stationTracks } from "./city-station-tracks.ts";
import { traceTramCircuitOnRails } from "./city-tram-track.ts";
import { alignSegmentToUndergroundStations, undergroundLineElevation } from "./city-transit-underground-track.ts";
import type { Point2 } from "./street-path-types.ts";
import { transitSize, type TransitMode } from "./street-transit-fleet.ts";
import { walkReach } from "../../../shared/layout/index.ts";

export type { SessionTransitHubMeta, SessionTransitLineMeta };

// Elevation for underground metro / S-Bahn tunnel alignments so they never clip surface buildings.
export const SUBWAY_Y = -2.2;

interface LowerServiceStop {
  id: string;
  dwell_ticks: number;
  travel_ticks: number;
  path: number[][];
}

interface LowerWorld {
  places?: Record<string, Record<string, unknown>> | undefined;
  services?: Record<string, unknown> | undefined;
  bodies?: Record<string, unknown> | undefined;
  routes?: Record<string, unknown> | undefined;
  navigation?: { nodes?: unknown[] | undefined; links?: unknown[][] | undefined; [key: string]: unknown } | undefined;
}

interface LowerSession {
  warnings?: string[];
  transitLines?: Record<string, SessionTransitLineMeta> | undefined;
  transitHubs?: Record<string, SessionTransitHubMeta> | undefined;
  transitStopLabels?: Record<string, Record<string, string>> | undefined;
  transitStopPoses?: Record<string, Record<string, [number, number, number]>> | undefined;
  transitEdgeStops?: Record<string, string[]> | undefined;
  [key: string]: unknown;
}

const round4 = (v: number): number => Math.round(v * 10000) / 10000;

/**
 * Seconds from the street to a metro or rail platform (and back): a concourse of about 60 m walked
 * at 1.34 m/s and one level of about 6 m climbed on stairs at 0.3 m/s vertical (Fruin's stair
 * speeds). Tram, bus and ferry stops sit at the kerb or pier. A planner charges a ride's access and
 * exit at every change of line as well, so the walk is charged once, on boarding: a change between two
 * lines then costs one platform-to-platform walk, where charging both ends would make it two.
 */
export const STATION_ACCESS_SECONDS = Math.round(60 / 1.34 + 6 / 0.3);
const platformSeconds = (mode: string): number => (mode === "train" || mode === "subway" ? STATION_ACCESS_SECONDS : 0);

function elevationOf(line: ResolvedTransitLine, undergroundIndex: number, city: string, bakedUndergroundY?: number): number {
  if (line.underground) return bakedUndergroundY ?? (SUBWAY_Y - undergroundIndex * 2.2);
  if (line.mode === "train" || line.mode === "subway") return TRACK_Y;
  if (line.mode === "tram") return RAIL_Y;
  if (line.mode === "ferry") return waterLevel(city);
  return ROAD_Y;
}

function sizeForMode(mode: string, scale: number, underground?: boolean): number[] {
  if (underground) return [0.7, 0.4, 0.6];
  const key: TransitMode = mode === "bus" || mode === "ferry" ? "bus" : mode === "tram" ? "tram" : "train";
  return transitSize(key, scale * 0.6);
}

function segmentLength(points: readonly Point2[]): number {
  let len = 0;
  for (let i = 1; i < points.length; i++) {
    len += Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]);
  }
  return len;
}

/** Prefer surface train stop coordinates for hub pins so egress uses platforms, not forecourt loops. */
function hubWalkTarget(hub: { id: string; at: Point2 }, network: ResolvedTransitNetwork): Point2 {
  const stops: Point2[] = [];
  for (const line of network.lines) {
    if (line.mode !== "train" || line.underground) continue;
    for (let i = 0; i < line.stops.length; i++) {
      if (line.hubIds[i] === hub.id && !line.stops[i]!.edge) stops.push(line.stops[i]!.at);
    }
  }
  if (!stops.length) return hub.at;
  let sx = 0, sz = 0;
  for (const p of stops) { sx += p[0]; sz += p[1]; }
  return [sx / stops.length, sz / stops.length];
}

function nearestWalkNode(
  nodes: readonly number[][],
  component: readonly number[],
  target: Point2,
  used: Set<number>,
): number | undefined {
  let best: number | undefined, bestD2 = Infinity;
  for (const idx of component) {
    if (used.has(idx)) continue;
    const pose = nodes[idx];
    if (!pose) continue;
    const dx = (pose[0] ?? 0) - target[0], dz = (pose[2] ?? 0) - target[1];
    const d2 = dx * dx + dz * dz;
    if (d2 < bestD2) { bestD2 = d2; best = idx; }
  }
  if (best !== undefined) used.add(best);
  return best;
}

const loopTicks = (stops: readonly LowerServiceStop[]): number => stops.reduce((sum, stop) => sum + stop.dwell_ticks + stop.travel_ticks, 0);

/** The stop a vehicle reaches `ticks` after leaving stop `first`, so a fleet starts evenly spaced in time. */
function stopAfterTicks(stops: readonly LowerServiceStop[], first: number, ticks: number): number {
  let idx = first, elapsed = 0;
  for (let n = 0; n < stops.length; n++) {
    const stop = stops[idx]!, leg = stop.dwell_ticks + stop.travel_ticks;
    if (elapsed + leg / 2 > ticks) break;
    elapsed += leg;
    idx = (idx + 1) % stops.length;
  }
  return idx;
}

interface BuiltLine {
  edgeStops: Set<string>;
  serviceId: string;
  stops: LowerServiceStop[];
  targetFleet: number;
  bodySize: number[];
  stagger: number;
  /** Where the line's own tracks lie apart, the stops they belong to: a train starts from a station once, not from each track. */
  stations?: ReadonlyMap<string, Point2> | undefined;
}

interface PlacedBody {
  at: number[];
  radius: number;
}

function overlapsAny(at: number[], radius: number, placed: readonly PlacedBody[]): boolean {
  for (const other of placed) {
    if (Math.abs((at[1] ?? 0) - (other.at[1] ?? 0)) > 1.5) continue;
    const dist = Math.hypot((at[0] ?? 0) - (other.at[0] ?? 0), (at[2] ?? 0) - (other.at[2] ?? 0));
    if (dist < radius + other.radius + 1.0) return true;
  }
  return false;
}

function placeVehicle(item: BuiltLine, round: number, placed: PlacedBody[], bodies: Record<string, unknown>): boolean {
  const radius = Math.hypot((item.bodySize[0] ?? 1) / 2, (item.bodySize[2] ?? 1) / 2);
  const realOffset = item.stops.findIndex((s) => !item.edgeStops.has(s.id));
  const first = Math.max(0, realOffset);
  const preferred = (stopAfterTicks(item.stops, first, (round * loopTicks(item.stops)) / item.targetFleet) + item.stagger) % item.stops.length;
  for (let offset = 0; offset < item.stops.length; offset++) {
    const stop = item.stops[(preferred + offset) % item.stops.length]!;
    const at = stop.path[0]!.slice(1), station = item.stations?.get(stop.id), place = station ? [station[0], at[1]!, station[1]] : at;
    if (overlapsAny(place, radius, placed)) continue;
    placed.push({ at: place, radius });
    bodies[`${item.serviceId}/${round + 1}`] = {
      at, size: item.bodySize, service: { line: item.serviceId, start: stop.id },
    };
    return true;
  }
  return false;
}

/**
 * Installs real-city public transport lines from baked OSM transit data onto `world` and `session`.
 * Returns true when real city lines were installed, false when the project should use legacy transit.
 */
export function installCityTransitLines(
  project: Society,
  world: LowerWorld,
  session: LowerSession,
  residentScale: number,
  tickMinutes: number,
  oldStops = false,
): boolean {
  const network = resolveCityTransit(project);
  const note = "Some transit lines are unavailable for this run.";
  const warn = (): void => {
    const warnings = session.warnings ??= [];
    if (!warnings.includes(note)) warnings.push(note);
  };
  if (network?.skippedLines) warn();
  if (!network?.lines.length) return false;
  const navNodes = Array.isArray(world.navigation?.nodes) ? (world.navigation.nodes as number[][]) : undefined;
  const navLinks = world.navigation?.links;
  const ferries = network.lines.filter((line) => line.mode === "ferry").map((line) => line.stops.map((stop) => stop.at));
  const walkComponent = navNodes?.length && navLinks?.length ? walkReach(navNodes, navLinks, ferries, { streetsOnly: !oldStops && ownChoice(project) }) : [];

  world.places ??= {};
  world.services ??= {};
  world.bodies ??= {};
  world.routes ??= {};
  session.transitLines ??= {};
  session.transitHubs ??= {};
  session.transitStopLabels ??= {};
  session.transitStopPoses ??= {};

  const usedWalkNodes = new Set<number>();
  for (const place of Object.values(world.places)) {
    if (typeof place.at === "number") usedWalkNodes.add(place.at);
  }
  const hubCounts = hubLineCounts(network);
  const denseNetwork = isDenseTransitNetwork(network);
  const activeHubs = routedHubIds(network);
  for (const hub of network.hubs) {
    if (!activeHubs.has(hub.id)) continue;
    const anchor = hubWalkTarget(hub, network);
    const node = walkComponent.length && navNodes ? nearestWalkNode(navNodes, walkComponent, anchor, usedWalkNodes) : undefined;
    const pose = node !== undefined ? navNodes?.[node] : undefined;
    world.places[hub.id] = { label: hub.name, kind: "square", ...(node !== undefined ? { at: node } : {}) };
    session.transitHubs[hub.id] = { name: hub.name, at: [pose?.[0] ?? hub.at[0], WALK_Y, pose?.[2] ?? hub.at[1]] };
  }

  const tickSeconds = Math.max(1, tickMinutes * 60);
  const corridorCount = new Map<string, number>();
  const built: BuiltLine[] = [];
  const placed: PlacedBody[] = [];
  const laneOffset = 1.05 * residentScale;
  const map = cityMapFor(network.cityId, project.mapArea);
  const placedReal = resolveRealTransitStops(map, network, residentScale, oldStops);
  let undergroundIndex = 0;

  for (const line of network.lines) {
    const k = line.stops.length;
    if (k < 2) continue;
    const serviceId = `line-${line.id}`;
    const hasLayers = Boolean(line.layers?.length);
    const bakedUnderY = line.underground ? undergroundLineElevation(network.stations, line.id) : undefined;
    const underSlot = line.underground || hasLayers ? undergroundIndex++ : 0;
    const y = elevationOf(line, underSlot, network.cityId, bakedUnderY);
    const viaduct = viaductProfile(network.cityId, line, y, SUBWAY_Y - underSlot * 2.2);
    const heightAt = viaduct ? viaduct.heightAt : y;
    const isSurfaceRail = (line.mode === "train" || line.mode === "subway") && !line.underground;
    const tramCircuit = line.mode === "tram" && !line.underground
      ? traceTramCircuitOnRails(map, line.points, line.stops)
      : null;
    const isUndergroundSubway = line.mode === "subway" && Boolean(line.underground) && Boolean(network.stations?.length);
    const segments = tramCircuit ? tramCircuit.forward : sliceLineSegments(line.points, line.stops, isSurfaceRail || isUndergroundSubway ? 0.3 : 0.9);
    const speedMps = (line.speedKmh * 1000) / 3600;
    const baseDwell = Math.max(1, Math.round(line.dwellSeconds / tickSeconds));
    const platformTicks = Math.round(platformSeconds(line.mode) / tickSeconds);

    interface CircuitEntry {
      stopId: string;
      name: string;
      hubId: string;
      at: Point2;
      dwellTicks: number;
      travelTicks: number;
      path: number[][];
      edge?: boolean | undefined;
    }
    const tracks = isSurfaceRail ? stationTracks(network.cityId, line) : undefined;
    const lineOffset = tramCircuit ? 0 : isSurfaceRail ? RAIL_OFFSET * residentScale : laneOffset;
    const circuit: CircuitEntry[] = [];
    for (let i = 0; i < k - 1; i++) {
      const stop = line.stops[i]!, shifted = tracks ? [...tracks.out[i]!] : offsetPolyline(segments[i]!, lineOffset);
      const aligned = isUndergroundSubway
        ? alignSegmentToUndergroundStations(shifted, network.stations, line.id, "forward", line.hubIds[i]!, line.hubIds[i + 1]!, line.points)
        : shifted;
      const seg = viaduct ? viaduct.densify(aligned) : aligned;
      const travelTicks = Math.max(2, Math.round((segmentLength(seg) * CITY_UNIT) / speedMps / tickSeconds));
      const dwellTicks = stop.dwellSeconds ? Math.max(1, Math.round(stop.dwellSeconds / tickSeconds)) : baseDwell;
      circuit.push({
        stopId: stop.id, name: stop.name, hubId: line.hubIds[i]!, at: stop.at,
        dwellTicks, travelTicks, path: buildCourse(seg, heightAt), ...(stop.edge && { edge: true }),
      });
    }
    for (let i = k - 1; i >= 1; i--) {
      const revIdx = k - 1 - i;
      const rawRev = tramCircuit ? tramCircuit.reverse[revIdx]! : [...segments[i - 1]!].reverse();
      const stop = line.stops[i]!, shifted = tracks ? [...tracks.back[revIdx]!] : offsetPolyline(rawRev, lineOffset);
      const aligned = isUndergroundSubway
        ? alignSegmentToUndergroundStations(shifted, network.stations, line.id, "reverse", line.hubIds[i]!, line.hubIds[i - 1]!, line.points)
        : shifted;
      const seg = viaduct ? viaduct.densify(aligned) : aligned;
      const travelTicks = Math.max(2, Math.round((segmentLength(seg) * CITY_UNIT) / speedMps / tickSeconds));
      const dwellTicks = stop.dwellSeconds ? Math.max(1, Math.round(stop.dwellSeconds / tickSeconds)) : baseDwell;
      circuit.push({
        stopId: i === k - 1 ? stop.id : `${stop.id}-r`, name: stop.name, hubId: line.hubIds[i]!, at: tracks?.stops[i] ?? stop.at,
        dwellTicks, travelTicks, path: buildCourse(seg, heightAt), ...(stop.edge && { edge: true }),
      });
    }

    stitchCircuitPaths(circuit.map((entry) => entry.path), line.mode === "train" || line.mode === "subway");

    const runningTicks = circuit.reduce((sum, s) => sum + s.dwellTicks + s.travelTicks, 0);
    // The fleet runs the line at its declared peak headway, at most one vehicle a stop: the planner's
    // timetable is the bodies themselves, so a short fleet stretches every wait on long surface lines.
    const headwayTicks = Math.max(12, Math.round((line.headway.peak * 60) / tickSeconds));
    const targetFleet = Math.max(1, Math.min(circuit.length, Math.round(runningTicks / headwayTicks) || 1));
    const targetLoop = targetFleet * headwayTicks;
    if (targetLoop > runningTicks) {
      const layover = Math.min(Math.round((targetLoop - runningTicks) / 2), Math.round(headwayTicks * 0.55));
      if (layover > 0) {
        circuit[0]!.dwellTicks += layover;
        circuit[k - 1]!.dwellTicks += layover;
      }
    }

    const stops: LowerServiceStop[] = circuit.map((entry) => ({
      id: entry.stopId, dwell_ticks: entry.dwellTicks, travel_ticks: entry.travelTicks, path: entry.path,
    }));
    if (!validTransitCircuit(stops)) {
      warn();
      continue;
    }

    // A corridor runs between a line's first and last hubs on the map: lines that differ only in where they leave
    // the map share one, so their bodies start staggered instead of reaching the same platforms together.
    const mapped = line.hubIds.filter((_, i) => !line.stops[i]!.edge);
    const corridorKey = `${line.mode}:${mapped[0] ?? line.hubIds[0]}:${mapped.at(-1) ?? line.hubIds[k - 1]}`;
    const stagger = corridorCount.get(corridorKey) ?? 0;
    const edgeIds = circuit.filter(entry => entry.edge).map(entry => entry.stopId);
    const item = { edgeStops: new Set(edgeIds), serviceId, stops, targetFleet, bodySize: sizeForMode(line.mode, residentScale, line.underground), stagger,
      stations: tracks && new Map(line.stops.flatMap(({ id, at }) => [[id, at], [`${id}-r`, at]] as const)) };
    if (!placeVehicle(item, 0, placed, world.bodies)) {
      warn();
      continue;
    }
    corridorCount.set(corridorKey, stagger + 1);
    built.push(item);
    world.services[serviceId] = { mode: line.mode, terminal: stops[0]!.id, capacity: line.capacity, stops };

    session.transitLines[serviceId] = {
      id: line.id, ref: line.ref, name: line.name, mode: line.mode, colour: line.colour,
      vehicleModel: line.vehicleModel, capacity: line.capacity, ...(line.underground ? { underground: true } : {}),
    };
    if (edgeIds.length) (session.transitEdgeStops ??= {})[serviceId] = edgeIds;
    const labels: Record<string, string> = {};
    const poses: Record<string, [number, number, number]> = {};
    const placedLinePoses = placedReal.stopPoses.get(serviceId);
    for (const entry of circuit) {
      labels[entry.stopId] = entry.name;
      const placedPose = placedLinePoses?.get(entry.stopId);
      if (placedPose) {
        poses[entry.stopId] = [round4(placedPose[0]), round4(placedPose[1]), round4(placedPose[2])];
      } else {
        const rawY = viaduct ? viaduct.heightAt(entry.at) : WALK_Y;
        const stopY = rawY > TRACK_Y + 0.5 ? rawY + PLATFORM_OVER_TRACK : WALK_Y;
        const resolved = isSurfaceRail && !entry.edge
          ? resolveRailPlatformPose(map, entry.at, stopY, line.points)
          : [entry.at[0], stopY, entry.at[1]] as const;
        poses[entry.stopId] = [round4(resolved[0]), round4(resolved[1]), round4(resolved[2])];
      }
    }
    session.transitStopLabels[serviceId] = labels;
    session.transitStopPoses[serviceId] = poses;

    const keptStops = routedStopIndices(line, hubCounts, denseNetwork);
    const keepStop = (idx: number): boolean => keptStops.has(idx);
    const emitHalf = (indices: readonly number[], dir: "o" | "r"): void => {
      for (let a = 0; a < indices.length; a++) {
        const fromEntry = circuit[indices[a]!]!;
        let ticks = 0;
        for (let b = a + 1; b < indices.length; b++) {
          const prevC = circuit[indices[b - 1]!]!;
          const toEntry = circuit[indices[b]!]!;
          ticks += prevC.travelTicks + (b > a + 1 ? prevC.dwellTicks : 0);
          if (!fromEntry.hubId || !toEntry.hubId || fromEntry.edge || toEntry.edge || fromEntry.hubId === toEntry.hubId) continue;
          const origI = dir === "o" ? a : k - 1 - a;
          const origJ = dir === "o" ? b : k - 1 - b;
          if (!keepStop(origI) || !keepStop(origJ)) continue;
          world.routes![`r-${line.id}-${dir}${a}-${b}`] = {
            from: fromEntry.hubId, to: toEntry.hubId, mode: line.mode, direction: "one_way",
            travel_ticks: Math.max(1, ticks),
            ride: { line: serviceId, board: fromEntry.stopId, alight: toEntry.stopId, access_ticks: platformTicks, exit_ticks: 0 },
          };
        }
      }
    };
    emitHalf(Array.from({ length: k }, (_, i) => i), "o");
    emitHalf([...Array.from({ length: k - 1 }, (_, i) => k - 1 + i), 0], "r");
  }

  // Subsequent fleet rounds share whatever platforms the first vehicles left free.
  const maxRound = Math.max(0, ...built.map(item => item.targetFleet));
  for (let round = 1; round < maxRound; round++) {
    for (const item of built) {
      if (round < item.targetFleet) placeVehicle(item, round, placed, world.bodies);
    }
  }

  return built.length > 0;
}
