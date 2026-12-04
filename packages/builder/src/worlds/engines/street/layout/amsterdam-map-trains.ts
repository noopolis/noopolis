// Trains that pass through Centraal Station on the real tracks. They decorate the map (the city's own rail runs
// trams), so the view moves them by the clock alone and no one rides them.
import { sampledPath, StreetGraph } from "../../../shared/layout/street-paths-graph.ts";
import type { AmsterdamMap } from "./amsterdam-map-data.ts";
import { WAY_SIDING, WAY_TUNNEL } from "./amsterdam-map-format.ts";
import { TRACK_Y } from "./amsterdam-map-levels.ts";
import { simplifyRuns } from "./amsterdam-map-simplify.ts";
import type { Point3 } from "./street-path-types.ts";
import type { RouteService } from "./street-router-types.ts";

/** Up to `count` through-routes between the two ends of the main line, each on its own pair of end tracks. */
export function passingTrains(map: AmsterdamMap, count = 3): RouteService[] {
  const runs = simplifyRuns(map.rails.filter((rail) => rail.kind === "rail" && !(rail.flags & (WAY_TUNNEL | WAY_SIDING))).map((rail) => rail.points), .2);
  const track = new StreetGraph(false, ["train"]);
  for (const run of runs) for (let i = 1; i < run.length; i++)
    track.link([run[i - 1]![0], TRACK_Y, run[i - 1]![1]], [run[i]![0], TRACK_Y, run[i]![1]], "rail");
  const ends = [...track.nodes.values()].filter((node) => node.out.size === 1).map((node) => node.at);
  const west = ends.filter((p) => p[0] < -60).sort((a, b) => a[0] - b[0]), east = ends.filter((p) => p[0] > 420).sort((a, b) => b[0] - a[0]);
  const trains: RouteService[] = [], used = new Set<Point3>();
  for (const from of west) for (const to of east) {
    if (trains.length >= count || used.has(from) || used.has(to)) continue;
    const legs = track.paths(from).to(to);
    const path = legs && legs.length > 1 && sampledPath(legs.map((edge) => ({ ...edge, mode: "train" })));
    if (!path || path.length < 300) continue;
    used.add(from);
    used.add(to);
    trains.push({ id: "scenery/train/" + trains.length, mode: "train", path });
  }
  return trains;
}
