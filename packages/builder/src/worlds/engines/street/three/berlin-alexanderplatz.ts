// The frame of Alexanderplatz station: metres along its hall (towards the south-east), across to the south-west, and
// above the rail head.
import type { Point2 } from "../../../shared/layout/index.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { VIADUCT_TRACK_Y } from "../layout/city-map-levels.ts";
import type { Point3 } from "./city-backdrop-sink.ts";

const ORIGIN: Point2 = [365, -137];
export const alexanderplatzYaw = Math.atan2(43.3, 42.2);
const c = Math.cos(alexanderplatzYaw), s = Math.sin(alexanderplatzYaw);

export const alexanderplatzPoint = (u: number, v: number, height: number): Point3 =>
  [ORIGIN[0] + (c * u - s * v) / CITY_UNIT, VIADUCT_TRACK_Y + height / CITY_UNIT, ORIGIN[1] + (s * u + c * v) / CITY_UNIT];

export function alexanderplatzFrame([x, z]: Point2): Point2 {
  const dx = (x - ORIGIN[0]) * CITY_UNIT, dz = (z - ORIGIN[1]) * CITY_UNIT;
  return [dx * c + dz * s, dz * c - dx * s];
}
