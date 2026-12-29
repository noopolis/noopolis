// How near a plant of a yard stands to the walls of the Detailed look.
import { inFootprint } from "../../../shared/layout/index.ts";
import type { CityMap } from "./city-map-data.ts";
import { projectOnSegment } from "./city-map-plane.ts";
import { housesOf, yardsOf } from "./city-yards-detailed.ts";

/** How far a point lies from the nearest wall within `reach`, in units; 0 inside a house or a shed. A `height` leaves out
 *  what a crown of that height stands over. */
export function clearOfWalls(map: CityMap, x: number, z: number, reach = 0.2, height = 0): number {
  const houses = housesOf(map);
  let clear = reach;
  const rings = [
    ...map.buildingsNear(x, z, reach).flatMap((b) => b.hidden || houses[b.index]!.top < height ? [] : [houses[b.index]!.rings]),
    ...(yardsOf(map)?.shedsNear(x, z, reach) ?? []).filter((shed) => shed.height >= height).map((shed) => [shed.ring]),
  ];
  for (const house of rings) {
    if (inFootprint([x, z], house)) return 0;
    for (const ring of house) ring.forEach((a, i) => { clear = Math.min(clear, projectOnSegment([x, z], a, ring[(i + 1) % ring.length]!).distance); });
  }
  return clear;
}
