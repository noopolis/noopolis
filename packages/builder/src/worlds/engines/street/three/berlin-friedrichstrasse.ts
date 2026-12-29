// The Stadtbahn runs at an angle to the city grid. Work in metres along the
// north rail (east positive), across to the south and above the rail head.
import type { MapCover, MapRail } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { VIADUCT_TRACK_Y } from "../layout/city-map-levels.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { renderLook } from "../../../core/index.ts";
import type { Point3 } from "./city-backdrop-sink.ts";

export const stationYaw = Math.atan2(9.3, 26.7);
const c = Math.cos(stationYaw), s = Math.sin(stationYaw);
export const metres = (m: number): number => m / CITY_UNIT;
export const stationPoint = (u: number, v: number, height: number): Point3 =>
  [-308.7 + metres(c * u - s * v), VIADUCT_TRACK_Y + metres(height), -86 + metres(s * u + c * v)];

export function stationFrame([x, z]: Point2): Point2 {
  const dx = (x + 308.7) * CITY_UNIT, dz = (z + 86) * CITY_UNIT;
  return [dx * c + dz * s, dz * c - dx * s];
}

export const isFriedrichstrasse = (city: string, cover: MapCover): boolean =>
  city === "berlin" && cover.name === "Friedrichstraße" && cover.box[0] < -308.7 && cover.box[1] > -308.7;

// The middle stair of platforms 4 and 3 reaches 6.8 m further east than its mapped opening and is a metre and a half
// narrower, as the station's own pictures show. Only the detailed look takes it. The end
// with the most points is where people step onto the stair.
const STAIR: readonly Point2[] = [[-25, 25.35], [-25, 28.4], [-8.6, 28.5], [-8.6, 27], [-8.6, 25.45]];
const longer = new WeakMap<MapCover, MapCover>();

/** A platform with its openings as they are built: the mapped one, but for the one stair that the map draws too short. */
export function builtPlatform(cover: MapCover): MapCover {
  if (cover.name !== "Berlin Friedrichstraße" || renderLook() !== "detailed") return cover;
  let built = longer.get(cover);
  if (!built) {
    const rings = cover.rings.map((ring, i) => {
      const us = ring.map((p) => stationFrame(p)), [u0, v0] = us[0]!;
      return i && Math.abs(u0 + 25) < 1 && Math.abs(v0 - 24.5) < 1 ? STAIR.map(([u, v]): Point2 => { const [x, , z] = stationPoint(u, v, 0); return [x, z]; }) : ring;
    });
    longer.set(cover, built = rings.some((ring, i) => ring !== cover.rings[i]) ? { ...cover, rings } : cover);
  }
  return built;
}

// The baked map has no electrification tag. These four junctions identify the
// two through ways and their continuations to the Spree and Friedrichstraße.
// Both are digitised with the island on the right, the conductor on the left.
const junctions: Point2[] = [[-337.2, -95.9], [-285, -78.1], [-340.8, -91.6], [-285.7, -74.1]];
export function islandTrack(rail: MapRail): boolean {
  const a = rail.points[0]!, b = rail.points.at(-1)!;
  return junctions.some(([x, z]) => (x === a[0] && z === a[1]) || (x === b[0] && z === b[1]));
}

// Cross sections through the two mapped shed outlines (4619, 4699). The
// eastern throat narrows, so a constant-width extrusion misses the pier line.
export const WEST = -68, BAY = 7, BAYS = 18, EAST = WEST + BAY * BAYS;
const stations = [
  [-68, 16, 50.5], [-40, 17.3, 53.6], [-16, 17.2, 53.9],
  [8, 16.4, 53.45], [29, 15.25, 52.15], [44, 13.95, 48.8], [58, 12.9, 45],
] as const;

export function columns(u: number): [number, number, number] {
  const end = stations.findIndex(row => row[0] >= u);
  const i = end < 0 ? stations.length - 1 : Math.max(1, end);
  const a = stations[i - 1]!, b = stations[i]!, t = (u - a[0]) / (b[0] - a[0]);
  // Track 6 turns north from the origin, shifting 0.80 m in 60 m.
  const north = -3.1 - Math.max(0, u) * 0.8 / 60;
  return [north, a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])];
}
