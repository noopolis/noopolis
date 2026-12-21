// Orthogonal axes of the minimum rectangle of urn:p-lod:id:r7-i8-p1.
// Local coordinates in metres, positive east across the square and south along it.
import { CITY_UNIT } from "./city-map-format.ts";
import type { Point2 } from "./street-path-types.ts";

export const forumYaw = -22.94672548 * Math.PI / 180;
const c = Math.cos(forumYaw), s = Math.sin(forumYaw);
const east = -318.1948, south = 170.76155;

export function forumPoint(u: number, v: number): Point2 {
  return [(east + c * u - s * v) / CITY_UNIT, (south + s * u + c * v) / CITY_UNIT];
}

export function forumMetres(x: number, z: number): Point2 {
  const dx = x * CITY_UNIT - east, dz = z * CITY_UNIT - south;
  return [dx * c + dz * s, dz * c - dx * s];
}

// Gatehouse dimensions in metres (Roman City Gates, Porta Marina).
export const marinaDepth = 34.3, marinaWidth = 10.3;
