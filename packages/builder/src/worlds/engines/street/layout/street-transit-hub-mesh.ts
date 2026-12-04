import { illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import type { Point } from "../../../shared/layout/scene-camera.ts";
import type { HubPose, TransitHub } from "./street-transit-hub.ts";
import { BERLIN_BVG_YELLOW, BERLIN_FLAGSTONE, BERLIN_IRON } from "./skin-berlin.ts";

// The modern skins draw a transit hub as a bus terminal: a paved apron with a
// painted stall for every parked bus, a raised boarding island beside the
// driveway, and an open hall whose roof covers the walk to the city sidewalk.
// The bay's own canopy is the station shelter drawn with the other stops.
const teal = "#3c8885", ivory = "#f1deb3", steel = "#4c6267";

function stallMarking(mesh: CitySolids, [x, y, z, heading]: HubPose, length: number, width: number): void {
  const c = Math.cos(heading), s = Math.sin(heading), line = 0.07;
  const at = (u: number, v: number): Point => [x + u * c - v * s, y, z + u * s + v * c];
  const strip = (u0: number, v0: number, u1: number, v1: number) =>
    mesh.face([at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)], "#e6e0c8");
  const hl = length / 2 + 0.25, hw = width / 2 + 0.22;
  strip(-hl, -hw - line, hl, -hw);
  strip(-hl, hw, hl, hw + line);
  strip(-hl - line, -hw - line, -hl, hw + line);
}

export function transitHubMesh(mesh: CitySolids, hub: TransitHub, busSize: number[], architecture?: string): void {
  const berlin = architecture === "berlin";
  const accent = berlin ? BERLIN_BVG_YELLOW : teal, frame = berlin ? BERLIN_IRON : steel, deck = berlin ? BERLIN_FLAGSTONE : "#dad2b6";
  const s = hub.scale, top = hub.height + 0.006, [length = 0, width = 0] = busSize;
  const north = Math.min(hub.zA, hub.zB) + hub.roadHalf, south = Math.max(hub.zA, hub.zB) - hub.roadHalf;
  mesh.tag(hub.id);
  // Apron west of the driveway, framed by a raised curbed lot border so the
  // terminal sits on a plotted city parcel rather than bare road asphalt.
  const apronEast = hub.x - hub.roadHalf, apronWest = hub.left;
  const apronSpanX = apronEast - apronWest, apronSpanZ = south - north;
  const apronCx = (apronEast + apronWest) / 2, apronCz = (north + south) / 2;
  const border = 0.34 * s;
  mesh.ground(apronCx, apronCz, apronSpanX, apronSpanZ, top - 0.004, "#6d777a");
  mesh.box(apronWest + border / 2, 0.043, apronCz, border, 0.23, apronSpanZ, "#c9c7ad");
  mesh.box(apronCx, 0.043, north + border / 2, apronSpanX, 0.23, border, "#c9c7ad");
  mesh.box(apronCx, 0.043, south - border / 2, apronSpanX, 0.23, border, "#c9c7ad");
  mesh.ground(apronWest + border / 2, apronCz, border * 0.55, Math.max(0.2, apronSpanZ - border * 2), 0.279, "#aabc8c");
  for (const stall of hub.stalls) stallMarking(mesh, [stall[0], top, stall[2], stall[3]], length, width);
  // Arrows on the northbound lane show the one-way loop through the bay.
  for (const z of [hub.z + 8 * s, hub.z - 8 * s]) {
    const x = hub.x + hub.lane;
    mesh.face([[x - 0.09 * s, top, z + 0.9 * s], [x + 0.09 * s, top, z + 0.9 * s], [x + 0.09 * s, top, z - 0.2 * s], [x - 0.09 * s, top, z - 0.2 * s]], "#e6e0c8");
    mesh.face([[x - 0.4 * s, top, z - 0.15 * s], [x + 0.4 * s, top, z - 0.15 * s], [x, top, z - 0.75 * s]], "#e6e0c8");
  }
  // The raised island holds the boarding edge and the hall.
  const [west, east] = hub.island, cx = (west + east) / 2, cz = (north + south) / 2;
  mesh.box(cx, 0.043, cz, east - west - 0.3 * s, 0.23, south - north - 0.6 * s, "#c9c7ad");
  mesh.ground(cx, cz, east - west - 0.9 * s, south - north - 1.2 * s, 0.279, deck);
  mesh.ground(west + 0.32 * s, hub.z, 0.1 * s, 7 * s, 0.283, "#efbe6c");
  // An open hall over the walk from the bay to the crossing.
  const { hall } = hub, hx = (hall.from + hall.to) / 2, long = hall.to - hall.from, wide = 2.4 * s;
  for (const x of [hall.from + 0.12 * s, hx, hall.to - 0.12 * s])
    for (const z of [hall.z - wide / 2, hall.z + wide / 2]) mesh.box(x, 0.27, z, 0.12 * s, 1.5 * s, 0.12 * s, frame);
  mesh.box(hx, 0.27 + 1.5 * s, hall.z, long + 0.5 * s, 0.14 * s, wide + 0.5 * s, ivory);
  mesh.box(hx, 0.27 + 1.64 * s, hall.z, long + 0.58 * s, 0.16 * s, wide + 0.58 * s, accent);
  const lamp = illuminated("#f5dfad");
  for (const x of [hall.from + long * 0.3, hall.from + long * 0.7]) mesh.box(x, 0.27 + 1.43 * s, hall.z, 0.12 * s, 0.03 * s, wide * 0.7, lamp);
  // A bench and a departures board inside the hall, clear of the walk.
  mesh.box(hx, 0.27, hall.z + wide / 2 - 0.3 * s, long * 0.6, 0.42 * s, 0.36 * s, "#bd956c");
  mesh.box(hx, 0.27 + 0.62 * s, hall.z - wide / 2 + 0.2 * s, long * 0.5, 0.4 * s, 0.08 * s, "#445657");
  // A pylon at the driveway entrance marks the station from the street.
  const pylonZ = south - 0.6 * s, pylonX = east - 0.6 * s;
  mesh.box(pylonX, 0.27, pylonZ, 0.14 * s, 1.9 * s, 0.14 * s, frame);
  mesh.box(pylonX, 0.27 + 1.9 * s, pylonZ, 0.62 * s, 0.62 * s, 0.16 * s, accent);
  mesh.box(pylonX, 0.27 + 2.05 * s, pylonZ, 0.36 * s, 0.32 * s, 0.18 * s, illuminated(ivory));
  mesh.tag(null);
}
