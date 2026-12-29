// Trains that pass through a city's main station (Amsterdam Centraal) on the real tracks. They decorate the map (the
// city's own rail runs trams), so the view moves them by the clock alone and no one rides them. Which service each departure runs is
// behavior and lives here; how a service looks is the skin's (`transport.train.trains`).
import type { RailService } from "@noopolis/model";
import { finishSteps, type WorkSteps } from "../../../core/index.ts";
import { sampledPath, StreetGraph } from "../../../shared/layout/index.ts";
import type { CityMap } from "./city-map-data.ts";
import { croppedMapInfo } from "./city-map-crop.ts";
import { CITY_UNIT, WAY_SIDING, WAY_TUNNEL } from "./city-map-format.ts";
import { TRACK_Y } from "./city-map-levels.ts";
import { ringArea } from "./city-map-plane.ts";
import { simplifyRuns } from "./city-map-simplify.ts";
import { grandStation } from "./city-map-station.ts";
import { cityById } from "./city-registry.ts";
import { railElevationProfile } from "./city-transit-elevation.ts";
import type { Point2, Point3 } from "./street-path-types.ts";
import type { SceneryTrain } from "./street-router-types.ts";

function elevatedTrainPath(map: CityMap, legs: readonly { from: Point3; to: Point3; length: number }[]) {
  if (legs.length <= 1) return null;
  const rawPts: Point2[] = [[legs[0]!.from[0], legs[0]!.from[2]], ...legs.map((edge): Point2 => [edge.to[0], edge.to[2]])];
  const profile = railElevationProfile(map, rawPts, TRACK_Y);
  if (!profile) return sampledPath(legs.map((edge) => ({ ...edge, mode: "train" })));
  const pts = profile.densify(rawPts);
  const elevated: { from: Point3; to: Point3; length: number; mode: string }[] = [];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!, b = pts[i]!;
    const from: Point3 = [a[0], profile.heightAt(a), a[1]];
    const to: Point3 = [b[0], profile.heightAt(b), b[1]];
    const length = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
    elevated.push({ from, to, length, mode: "train" });
  }
  return sampledPath(elevated);
}

/** Up to the city's `count` through-routes (city.json `transport.trains`) between the track ends west of `from` and
 *  east of `to`, each on its own pair of end tracks, its services in the city's rotations: every service stops at the
 *  main station. A city with no trains has none. */
export function passingTrains(map: CityMap): SceneryTrain[] {
  return finishSteps(passingTrainsInSteps(map));
}

/** Stepped version of `passingTrains` that yields between graph setup and elevated train profiles. */
export function* passingTrainsInSteps(map: CityMap): WorkSteps<SceneryTrain[]> {
  const config = cityById(map.city).definition.transport.trains, projection = cityById(map.city).projection;
  if (!config) return [];
  const fromPt = projection.point(config.from), toPt = projection.point(config.to), { count, rotations } = config;
  const dx = toPt[0] - fromPt[0], dz = toPt[1] - fromPt[1], span = Math.hypot(dx, dz) || 1;
  const northSouth = Math.abs(dz) > Math.abs(dx) * 2;
  const ux = dx / span, uz = dz / span;
  const along = (p: Point3): number => (northSouth ? p[0] * ux + p[2] * uz : p[0]);
  const fromD = northSouth ? fromPt[0] * ux + fromPt[1] * uz : fromPt[0];
  const toD = northSouth ? toPt[0] * ux + toPt[1] * uz : toPt[0];
  const runs = simplifyRuns(map.rails.filter((rail) => rail.kind === "rail" && !(rail.flags & (WAY_TUNNEL | WAY_SIDING))).map((rail) => rail.points), .2);
  const track = new StreetGraph(false, ["train"]);
  for (const run of runs) for (let i = 1; i < run.length; i++) {
    const a = run[i - 1]!, b = run[i]!;
    track.link([a[0], TRACK_Y, a[1]], [b[0], TRACK_Y, b[1]], "rail");
  }
  yield;
  const ends = [...track.nodes.values()].filter((node) => node.out.size === 1).map((node) => node.at);
  const cropped = Boolean(croppedMapInfo(map));
  const croppedStation = (): readonly [number, number] | undefined => {
    let best: { centre: readonly [number, number]; area: number } | undefined;
    for (const b of map.buildings) {
      if (b.hidden || b.use !== "station" || b.partOf !== undefined) continue;
      const area = ringArea(b.rings[0] ?? []);
      if (!best || area > best.area) best = { centre: b.centre, area };
    }
    if (best) return best.centre;
    const plat = map.cover.find((c) => c.kind === "platform");
    return plat ? [(plat.box[0] + plat.box[1]) / 2, (plat.box[2] + plat.box[3]) / 2] as const : undefined;
  };
  const station = map.buildings.find(grandStation)?.centre ?? (cropped ? croppedStation() : undefined);
  if (config.terminus && !cropped) return terminusTrains(map, track, ends, fromPt, toPt, count, config.headway, rotations);
  let startCutoff = fromD, endCutoff = toD, minPath = 300;
  if (cropped && ends.length >= 2) {
    const coords = ends.map(along);
    const minA = Math.min(...coords), maxA = Math.max(...coords), railSpan = maxA - minA;
    const edgeBand = Math.max(12, railSpan * 0.18);
    startCutoff = Math.max(fromD, minA + edgeBand);
    endCutoff = Math.min(toD, maxA - edgeBand);
    minPath = Math.min(300, Math.max(60, railSpan * 0.55));
  }
  const west = ends.filter((p) => along(p) < startCutoff).sort((a, b) => along(a) - along(b));
  const east = ends.filter((p) => along(p) > endCutoff).sort((a, b) => along(b) - along(a));
  const trains: SceneryTrain[] = [], used = new Set<Point3>();
  for (const from of west) for (const to of east) {
    if (trains.length >= count || used.has(from) || used.has(to)) continue;
    const legs = track.paths(from).to(to);
    const path = legs ? elevatedTrainPath(map, legs) : null;
    if (!path || path.length < minPath) continue;
    used.add(from);
    used.add(to);
    const n = trains.length;
    trains.push({ id: "scenery/train/" + n, mode: "train", path, services: rotations[n % rotations.length]!, reverse: n % 2 === 1,
      stop: station ? nearestDistance(path.atDistance, path.length, station) : path.length / 2, unit: CITY_UNIT,
      // Tracks start their timetables apart so the trains do not all meet at the station.
      headway: config.headway + n * 7 });
    yield;
  }
  return trains;
}

// Dead-end terminus routes (Firenze SMN): each route enters from an outer throat end near `from` and runs into a
// distinct platform buffer stop near `to`, then reverses back out along the same track after dwelling.
function terminusTrains(map: CityMap, track: StreetGraph, ends: readonly Point3[], fromRef: readonly [number, number], toRef: readonly [number, number],
  count: number, headway: number, rotations: readonly (readonly RailService[])[]): SceneryTrain[] {
  const dist = (p: Point3, ref: readonly [number, number]): number => Math.hypot(p[0] - ref[0], p[2] - ref[1]);
  const buffers = ends.filter((p) => dist(p, toRef) < 95).sort((a, b) => dist(a, toRef) - dist(b, toRef));
  const throats = ends.filter((p) => dist(p, toRef) >= 95).sort((a, b) => dist(a, fromRef) - dist(b, fromRef));
  const trains: SceneryTrain[] = [], usedBuffers: Point3[] = [];
  for (const buffer of buffers) {
    if (trains.length >= count) break;
    // Spread trains across distinct platforms rather than crowding adjacent rails.
    if (usedBuffers.some((b) => Math.hypot(b[0] - buffer[0], b[2] - buffer[2]) < 3.5)) continue;
    let chosen: ReturnType<typeof sampledPath> | null = null;
    for (const throat of throats) {
      const legs = track.paths(throat).to(buffer);
      const path = legs ? elevatedTrainPath(map, legs) : null;
      if (path && path.length >= 130 && (!chosen || path.length > chosen.length)) chosen = path;
    }
    if (!chosen) continue;
    usedBuffers.push(buffer);
    const n = trains.length;
    trains.push({
      id: "scenery/train/" + n, mode: "train", path: chosen, services: rotations[n % rotations.length]!, reverse: false,
      stop: Math.max(BRAKE, chosen.length - 2), unit: CITY_UNIT, headway: headway + n * 11, terminus: true,
    });
  }
  return trains;
}

// Line speed through the station area (about 45 km/h at four game seconds a tick), the braking distance to a stop
// and the dwell at the platform, in units and ticks.
const CRUISE = 20, BRAKE = 60, DWELL = 20;

/** The departure running on a track at a tick: its number from the first, the service it runs and its time out. */
export function departureAt(train: SceneryTrain, tick: number): { number: number; service: RailService; time: number } {
  const number = Math.max(0, Math.floor(tick / train.headway));
  return { number, service: train.services[number % train.services.length]!, time: tick - number * train.headway };
}

/**
 * How far along its run the front of a train `length` units long is `time` ticks after it entered the map: it runs
 * in at line speed, brakes to stand centred on the main station's platforms, waits, and runs out. Null once it has left.
 */
export function runFront(train: SceneryTrain, length: number, time: number): number | null {
  if (time < 0) return null;
  if (train.terminus) {
    const stopAt = Math.min(train.path.length - 1.5, train.stop);
    const brakeDist = Math.min(BRAKE, Math.max(10, stopAt)), brake = CRUISE * CRUISE / (2 * brakeDist);
    const slow = 2 * brakeDist / CRUISE, arrive = (stopAt - brakeDist) / CRUISE;
    let front: number;
    if (time < arrive) front = time * CRUISE;
    else if (time < arrive + slow) { const t = time - arrive; front = stopAt - brakeDist + CRUISE * t - brake * t * t / 2; }
    else if (time < arrive + slow + DWELL) front = stopAt;
    else if (time < arrive + 2 * slow + DWELL) { const t = time - arrive - slow - DWELL; front = stopAt - brake * t * t / 2; }
    else front = stopAt - brakeDist - CRUISE * (time - arrive - 2 * slow - DWELL);
    return front <= 0 ? null : front;
  }
  const stopAt = Math.max(BRAKE, (train.reverse ? train.path.length - train.stop : train.stop) + length / 2);
  const brake = CRUISE * CRUISE / (2 * BRAKE), slow = 2 * BRAKE / CRUISE, arrive = (stopAt - BRAKE) / CRUISE;
  let front: number;
  if (time < arrive) front = time * CRUISE;
  else if (time < arrive + slow) { const t = time - arrive; front = stopAt - BRAKE + CRUISE * t - brake * t * t / 2; }
  else if (time < arrive + slow + DWELL) front = stopAt;
  else if (time < arrive + 2 * slow + DWELL) { const t = time - arrive - slow - DWELL; front = stopAt + brake * t * t / 2; }
  else front = stopAt + BRAKE + CRUISE * (time - arrive - 2 * slow - DWELL);
  return front - length > train.path.length ? null : front;
}

/** When a through train `length` units long stands at the main station, in ticks after it entered the map. */
export function platformWindow(train: SceneryTrain, length = 75): [arrive: number, leave: number] {
  const stopAt = Math.max(BRAKE, (train.reverse ? train.path.length - train.stop : train.stop) + length / 2);
  const arrive = (stopAt + BRAKE) / CRUISE;
  return [arrive, arrive + DWELL];
}

// The distance along a path nearest a point, to a unit.
function nearestDistance(at: (distance: number) => { at: Point3 }, length: number, [x, z]: readonly [number, number]): number {
  let best = 0, gap = Infinity;
  for (let d = 0; d <= length; d += 1) {
    const [px, , pz] = at(d).at, g = Math.hypot(px - x, pz - z);
    if (g < gap) [best, gap] = [d, g];
  }
  return best;
}
