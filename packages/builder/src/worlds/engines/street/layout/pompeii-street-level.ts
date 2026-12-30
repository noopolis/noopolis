// Drawn ground elevation outside a Pompeii venue, delegating to the single shared ground-surface height source.
import type { CityMap } from "./city-map-data.ts";
import { groundSurfaceY } from "./city-ground-level.ts";

/** The top of what is drawn on the ground at a point, world units. */
export function streetLevel(map: CityMap, x: number, z: number): number {
  return groundSurfaceY(map, x, z);
}
