import { Surface } from "../../../shared/three/index.ts";
import type { MapBox } from "../layout/city-map-data.ts";
import { rgb } from "./city-backdrop-sink.ts";

// Past the survey there is only haze over a level plain. Vary the length of
// the transition to avoid drawing the outline of the rectangular data crop.
export const HAZE = rgb("#98a18e");

function feather(distance: number, along: number): number {
  if (distance > 1400) return 1;
  const span = 1050 + 175 * Math.sin(along / 410) + 115 * Math.sin(along / 164);
  const t = Math.min(1, Math.max(0, (distance - 60) / span));
  return t * t * (3 - 2 * t);
}

export function surveyWeight([l, r, n, f]: MapBox, x: number, z: number): number {
  return feather(Math.min(x - l, r - x), z) * feather(Math.min(z - n, f - z), x);
}

// Negative values carry a continuous reflection weight in the terrain shader.
export function waterSurface(weight: number): number {
  return weight === 1 ? Surface.water : weight > 0 ? -weight : Surface.grass;
}
