// Trains that pass through Centraal Station on the real tracks. They decorate the map (the city's own rail runs
// trams), so the view moves them by the clock alone and no one rides them. Which service each departure runs is
// behavior and lives here; how a service looks is the skin's (`transport.train.trains`).
import type { RailService } from "@noopolis/model";
import { sampledPath, StreetGraph } from "../../../shared/layout/street-paths-graph.ts";
import type { AmsterdamMap } from "./amsterdam-map-data.ts";
import { AMSTERDAM_UNIT, WAY_SIDING, WAY_TUNNEL } from "./amsterdam-map-format.ts";
import { TRACK_Y } from "./amsterdam-map-levels.ts";
import { simplifyRuns } from "./amsterdam-map-simplify.ts";
import { grandStation } from "./amsterdam-map-station.ts";
import type { Point3 } from "./street-path-types.ts";
import type { SceneryTrain } from "./street-router-types.ts";

// The service rotation of each track, in turn. Every service stops at Centraal; the high-speed sets run to Germany,
// Belgium and London on the same lines as the intercities.
const ROTATIONS: readonly (readonly RailService[])[] = [
  ["intercity", "high-speed", "intercity", "sprinter"],
  ["sprinter", "intercity", "high-speed", "intercity"],
  ["intercity", "sprinter", "intercity", "high-speed"],
];
const HEADWAY = 120;

/** Up to `count` through-routes between the two ends of the main line, each on its own pair of end tracks. */
export function passingTrains(map: AmsterdamMap, count = 3): SceneryTrain[] {
  const runs = simplifyRuns(map.rails.filter((rail) => rail.kind === "rail" && !(rail.flags & (WAY_TUNNEL | WAY_SIDING))).map((rail) => rail.points), .2);
  const track = new StreetGraph(false, ["train"]);
  for (const run of runs) for (let i = 1; i < run.length; i++)
    track.link([run[i - 1]![0], TRACK_Y, run[i - 1]![1]], [run[i]![0], TRACK_Y, run[i]![1]], "rail");
  const ends = [...track.nodes.values()].filter((node) => node.out.size === 1).map((node) => node.at);
  const west = ends.filter((p) => p[0] < -60).sort((a, b) => a[0] - b[0]), east = ends.filter((p) => p[0] > 420).sort((a, b) => b[0] - a[0]);
  const station = map.buildings.find(grandStation)?.centre;
  const trains: SceneryTrain[] = [], used = new Set<Point3>();
  for (const from of west) for (const to of east) {
    if (trains.length >= count || used.has(from) || used.has(to)) continue;
    const legs = track.paths(from).to(to);
    const path = legs && legs.length > 1 && sampledPath(legs.map((edge) => ({ ...edge, mode: "train" })));
    if (!path || path.length < 300) continue;
    used.add(from);
    used.add(to);
    const n = trains.length;
    trains.push({ id: "scenery/train/" + n, mode: "train", path, services: ROTATIONS[n % ROTATIONS.length]!, reverse: n % 2 === 1,
      stop: station ? nearestDistance(path.atDistance, path.length, station) : path.length / 2, unit: AMSTERDAM_UNIT,
      // Tracks start their timetables apart so the trains do not all meet at the station.
      headway: HEADWAY + n * 7 });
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
 * in at line speed, brakes to stand centred on Centraal's platforms, waits, and runs out. Null once it has left.
 */
export function runFront(train: SceneryTrain, length: number, time: number): number | null {
  if (time < 0) return null;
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

// The distance along a path nearest a point, to a unit.
function nearestDistance(at: (distance: number) => { at: Point3 }, length: number, [x, z]: readonly [number, number]): number {
  let best = 0, gap = Infinity;
  for (let d = 0; d <= length; d += 1) {
    const [px, , pz] = at(d).at, g = Math.hypot(px - x, pz - z);
    if (g < gap) [best, gap] = [d, g];
  }
  return best;
}
