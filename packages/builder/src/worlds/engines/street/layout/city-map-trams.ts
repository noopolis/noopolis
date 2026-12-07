// The tram line of a real-map Amsterdam: the mapped tram stop nearest each district, joined in a line along the
// real tram tracks. The track the trams run on is the mapped track between those stops.
import { StreetGraph } from "../../../shared/layout/street-paths-graph.ts";
import type { CityMap, MapWay } from "./city-map-data.ts";
import { WAY_TUNNEL } from "./city-map-format.ts";
import { RAIL_Y } from "./city-map-levels.ts";
import { Pins, WayIndex, type MapStopPin } from "./city-map-network.ts";
import { keepJoiningEdges, prunedGraph } from "./city-map-prune.ts";
import { simplifyRuns } from "./city-map-simplify.ts";
import { stopGroups, type MapSite } from "./city-map-sites.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

export interface TramLine { track: StreetGraph; stops: MapStopPin[] }

export function tramLine(map: CityMap, sites: readonly MapSite[], walks: WayIndex,
  walkPins: [number, number, number, Point2][]): TramLine | null {
  const runs = simplifyRuns(map.rails.filter((rail) => rail.kind === "tram" && !(rail.flags & WAY_TUNNEL)).map((rail) => rail.points), 0.05);
  const rails = runs.map((points): MapWay => ({ kind: "service", flags: 0, layer: 0, points }));
  const index = new WayIndex(rails, () => true);
  const used = new Set<string>(), chosen: { id: string; walk: Point2; toward: Point2; ride: Point2; way: number; segment: number; t: number }[] = [];
  for (const [district, [x, z]] of stopGroups(sites)) {
    const stop = map.stops.filter((candidate) => candidate.kind === "tram" && !used.has(candidate.name))
      .map((candidate) => ({ candidate, track: index.nearest(candidate.at) }))
      .filter(({ track }) => track && track.distance < 6)
      .sort((a, b) => Math.hypot(a.candidate.at[0] - x, a.candidate.at[1] - z) - Math.hypot(b.candidate.at[0] - x, b.candidate.at[1] - z))[0];
    const walk = stop && walks.nearest(stop.candidate.at);
    if (!stop?.track || !walk) continue;
    used.add(stop.candidate.name);
    walkPins.push([walk.way, walk.segment, walk.t, walk.at]);
    chosen.push({ id: "rail/" + district, walk: walk.at, toward: stop.candidate.at, ride: stop.track.at, way: stop.track.way, segment: stop.track.segment, t: stop.track.t });
  }
  if (chosen.length < 2) return null;
  const pins = new Pins();
  for (const stop of chosen) pins.add(stop.way, stop.segment, stop.t, stop.ride);
  const full = new StreetGraph(false, ["rail", "tram", "train"]);
  rails.forEach((rail, w) => {
    const points = pins.points(w, rail.points).map(([x, z]): Point3 => [x, RAIL_Y, z]);
    for (let i = 1; i < points.length; i++) full.link(points[i - 1]!, points[i]!, "tram-street");
  });
  const rides = chosen.map((stop): Point3 => [stop.ride[0], RAIL_Y, stop.ride[1]]);
  const track = prunedGraph(full, keepJoiningEdges(full, rides));
  return { track, stops: chosen.map(({ id, walk, toward, ride }) => ({ id, mode: "rail", walk, toward, ride })) };
}
