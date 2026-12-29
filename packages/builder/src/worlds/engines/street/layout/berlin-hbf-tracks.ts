// The six upper tracks of Berlin Hauptbahnhof as the station model lays them: smooth lines through the mapped rails,
// shared with the model's build (blender/hbf_tracks.py). A mapped rail is a chain of straight pieces, so a car that
// follows it swings up to half a metre from side to side; on the model's line its doors keep to the platform edge.
import tracks from "./berlin-hbf-tracks.json" with { type: "json" };
import { findHauptbahnhof, hauptbahnhofFrame, hauptbahnhofTrackElevation } from "./berlin-landmark-hauptbahnhof-frame.ts";
import type { CityMap, MapCover } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { cityRailElevation } from "./city-transit-elevation.ts";
import type { Point2 } from "./street-path-types.ts";

/** Moves a point of a train onto the rail drawn there. */
export type RailSettle = (at: readonly number[]) => readonly number[];

const { west: WEST, east: EAST } = tracks;
const LINES = Object.entries(tracks.offsets);
/** The six upper tracks by number. */
export const HBF_TRACKS: readonly string[] = LINES.map(([name]) => name);
// Tracks lie at least four metres apart; the straight pieces of a simulated path stray 1.5 from the smooth line.
const REACH = 1.9;
// How far beyond the deck the cars of a train still climb the ramp one by one, in metres.
const RAMP = 260;

/** Distance of a track from the station curve at curve position `a`, in metres. */
export function hbfTrackOffset(track: string, a: number): number {
  const v = LINES.find(([name]) => name === track)![1], x = (a - WEST) / (EAST - WEST) * (v.length - 1);
  const i = Math.min(Math.max(Math.floor(x), 0), v.length - 2), f = x - i, p1 = v[i]!, p2 = v[i + 1]!;
  const p0 = v[i - 1] ?? 2 * p1 - p2, p3 = v[i + 2] ?? 2 * p2 - p1;
  return p1 + 0.5 * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0)));
}

/** Rail height above the ground at curve position `a`, in metres. */
export function hbfRailHeight(a: number): number {
  const pts = tracks.railZ as [number, number][];
  for (let i = 1; i < pts.length; i++) {
    const [a0, z0] = pts[i - 1]!, [a1, z1] = pts[i]!;
    if (a <= a1) return z0 + (z1 - z0) * Math.max(0, (a - a0) / (a1 - a0));
  }
  return pts[pts.length - 1]![1];
}

const curveT = (a: number): number => -7.15 + 0.225 * a + 0.00081 * a * a;
const curveSlope = (a: number): number => 0.225 + 0.00162 * a;

/** Station metres (east, south) of the point `off` metres south of the station curve at `a`. */
export function hbfTrackPoint(a: number, off: number): [s: number, t: number] {
  const slope = curveSlope(a), k = off / Math.hypot(1, slope);
  return [a - slope * k, curveT(a) + k];
}

/** Curve position and offset of a point in station metres. */
export function hbfTrackPosition(s: number, t: number): [a: number, off: number] {
  let a = s;
  for (let i = 0; i < 12; i++) {
    const slope = curveSlope(a), step = (s - a + (t - curveT(a)) * slope) / (1 + slope * slope);
    a += step;
    if (Math.abs(step) < 1e-4) break;
  }
  const slope = curveSlope(a);
  return [a, (t - curveT(a) - (s - a) * slope) / Math.hypot(1, slope)];
}

const covers = new WeakMap<CityMap, readonly MapCover[]>(), heights = new WeakMap<MapCover, number>();

/** The outlines of the model's upper platforms as map cover, for the people who get on and off there. */
export function hbfPlatformCovers(map: CityMap): readonly MapCover[] {
  let out = covers.get(map);
  if (out) return out;
  const building = map.city === "berlin" ? findHauptbahnhof(map) : undefined, frame = building && hauptbahnhofFrame(building);
  out = frame ? Object.values(tracks.platforms).map(({ north, south, ends, z }) => {
    const [west, east] = ends as [number, number], steps = 48;
    const edge = ([track, gap]: number[], side: number, k: number): Point2 => {
      const a = west + (east - west) * k / steps, [s, t] = hbfTrackPoint(a, hbfTrackOffset(String(track), a) + side * gap!);
      return frame.toWorld(s / CITY_UNIT, t / CITY_UNIT);
    };
    const at = Array.from({ length: steps + 1 }, (_, k) => k);
    const ring = [...at.map((k) => edge(north, 1, k)), ...at.reverse().map((k) => edge(south, -1, k))];
    const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
    const cover: MapCover = { kind: "platform", rings: [ring], box: [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)] };
    heights.set(cover, GROUND_Y + z / CITY_UNIT);
    return cover;
  }) : [];
  covers.set(map, out);
  return out;
}

/** Height of one of the model's platforms, undefined for any other cover. */
export const hbfPlatformY = (cover: MapCover): number | undefined => heights.get(cover);

const settles = new WeakMap<CityMap, RailSettle | null>();

/** Puts the cars of a train through Berlin Hauptbahnhof on the model's tracks and each at its own height on the ramps. */
export function hauptbahnhofRailSettle(map: CityMap): RailSettle | undefined {
  let settle = settles.get(map);
  if (settle === undefined) settles.set(map, settle = buildSettle(map));
  return settle ?? undefined;
}

function buildSettle(map: CityMap): RailSettle | null {
  const building = map.city === "berlin" ? findHauptbahnhof(map) : undefined;
  if (!building) return null;
  const frame = hauptbahnhofFrame(building), rails = cityRailElevation(map);
  return (at) => {
    const [x = 0, y = 0, z = 0] = at;
    if (y < GROUND_Y - 0.5) return at;
    const [u, v] = frame.fromWorld(x, z), s = u * CITY_UNIT, t = v * CITY_UNIT;
    if (s < WEST - RAMP || s > EAST + RAMP || Math.abs(t) > RAMP) return at;
    const [a, off] = hbfTrackPosition(s, t);
    if (a >= WEST && a <= EAST) {
      let line = Infinity;
      for (const [name] of LINES) {
        const o = hbfTrackOffset(name, a);
        if (Math.abs(o - off) < Math.abs(line - off)) line = o;
      }
      if (Math.abs(line - off) > REACH) return at;
      const [ls, lt] = hbfTrackPoint(a, line), [wx, wz] = frame.toWorld(ls / CITY_UNIT, lt / CITY_UNIT);
      return [wx, GROUND_Y + hbfRailHeight(a) / CITY_UNIT, wz];
    }
    const base = rails.nearestRailY(x, z, 1);
    return base === undefined ? at : [x, hauptbahnhofTrackElevation(map, x, z, building, base), z];
  };
}
