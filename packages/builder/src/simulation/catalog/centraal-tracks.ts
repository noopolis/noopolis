// Where Amsterdam Centraal's surface tracks run, so station proofs can tell a walker on the rails from one on a
// platform or a level crossing.
import { amsterdamSociety } from "./amsterdam-society.ts";
import { cityMap } from "../../worlds/engines/street/layout/city-map-data.ts";
import { WAY_TUNNEL } from "../../worlds/engines/street/layout/city-map-format.ts";
import { projectOnSegment } from "../../worlds/engines/street/layout/city-map-plane.ts";
import { cityMapScene } from "../../worlds/engines/street/layout/city-map-scene.ts";
import { inFootprint } from "../../worlds/shared/layout/footprint-geometry.ts";

// Amsterdam Centraal: the NS platforms and their tracks and the forecourt tram loop, short of the Stationsplein tram
// stops beyond the forecourt.
const station = { xmin: 100, xmax: 320, zmin: -340, zmax: -225 };
const inStation = (x: number, z: number): boolean => x >= station.xmin && x <= station.xmax && z >= station.zmin && z <= station.zmax;
const map = cityMap("amsterdam");
const platforms = map.cover.filter((cover) => cover.kind === "platform");
// Surface track: tunnels carry no walkers to collide with, and a flag-free run is at grade.
const tracks = map.rails.filter((rail) => !(rail.flags & WAY_TUNNEL) && rail.points.some(([x, z]) => inStation(x, z)));
const onPlatform = (x: number, z: number): boolean => platforms.some(({ box: [l, r, n, f], rings }) =>
  x >= l && x <= r && z >= n && z <= f && inFootprint([x, z], rings));
/** The direction of the track under a point, or undefined when the point stands off every track. */
export const trackUnder = (x: number, z: number, reach = 0.45): number | undefined => {
  if (!inStation(x, z) || onPlatform(x, z)) return undefined;
  for (const { points } of tracks) {
    for (let i = 0; i + 1 < points.length; i++) {
      const a = points[i]!, b = points[i + 1]!;
      if (projectOnSegment([x, z], a, b).distance < reach) return Math.atan2(b[1] - a[1], b[0] - a[0]);
    }
  }
  return undefined;
};
// A walk link that runs along a track for 2 units (about 5 m), not across it at a level crossing, puts the crowd
// drawn on it on the rails.
export const walkLinksOnTrack = (): number => {
  let count = 0;
  for (const edge of cityMapScene(amsterdamSociety(), true, true).streetPaths!.walk.edges) {
    const dx = edge.to[0] - edge.from[0], dz = edge.to[2] - edge.from[2], heading = Math.atan2(dz, dx);
    let along = 0;
    for (let s = 0; s <= 6; s++) {
      const track = trackUnder(edge.from[0] + dx * s / 6, edge.from[2] + dz * s / 6);
      if (track !== undefined && Math.abs(Math.cos(track - heading)) > 0.7) along++;
    }
    if (along >= 2 && edge.length * along / 7 >= 2) count++;
  }
  return count;
};
