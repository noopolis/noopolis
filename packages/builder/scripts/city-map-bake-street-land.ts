// Where the map of the city has something: a street, a rail, a house or a piece of land. The registers reach farther
// than the map, and a lamp out there would stand alone on empty ground.
import type { CityMap } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { CITY_UNIT } from "../src/worlds/engines/street/layout/city-map-format.ts";
import type { Point2 } from "../src/worlds/shared/layout/index.ts";

const CELL = 20 / CITY_UNIT, STEP = 10 / CITY_UNIT, REACH_CELLS = 2;

/** Tells whether a place lies within about 40 m of anything the map draws. */
export function mappedLand(map: CityMap): (x: number, z: number) => boolean {
  const cells = new Set<string>(), cell = (v: number): number => Math.floor(v / CELL);
  const line = (points: readonly Point2[]): void => points.forEach(([x, z], i) => {
    const [px, pz] = points[Math.max(0, i - 1)]!, parts = Math.max(1, Math.ceil(Math.hypot(x - px, z - pz) / STEP));
    for (let k = 0; k <= parts; k++) cells.add(`${cell(px + (x - px) * k / parts)},${cell(pz + (z - pz) * k / parts)}`);
  });
  for (const { points } of [...map.ways, ...map.rails]) line(points);
  for (const { rings } of [...map.buildings, ...map.cover]) for (const ring of rings) line([...ring, ring[0]!]);
  return (x, z) => {
    for (let i = -REACH_CELLS; i <= REACH_CELLS; i++) for (let j = -REACH_CELLS; j <= REACH_CELLS; j++) if (cells.has(`${cell(x) + i},${cell(z) + j}`)) return true;
    return false;
  };
}
