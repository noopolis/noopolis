// The planters of the yards in the Detailed look: a pot of clay, concrete or zinc with a rim and soil. Its plants are bushes
// (city-yard-plants.ts).
import { hashOf, rgb, type BackdropSink } from "./city-backdrop-sink.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import type { YardProp } from "../layout/city-map-yards.ts";
import { clearOfObstacles, clearOfWalls } from "../layout/city-yards-walls.ts";
import { block } from "./city-detail-parts.ts";

/** Where the soil lies above the ground. */
export const PLANTER_TOP = 0.17;
const POTS = ["#8a6552", "#8d8a83", "#5d6264", "#7a5c4b"].map(rgb), SOIL = rgb("#33291f"), FOOT = 0.75, RIM = 1.12;

/** Whether a prop is a planter that stands free: not on a street, a track or in a house. */
export const planterStands = (map: CityMap, { kind, at: [x, z] }: YardProp): boolean => kind === "planter" && clearOfObstacles(map, x, z) && clearOfWalls(map, x, z) > 0;

export function drawPlanter(sink: BackdropSink, map: CityMap, prop: YardProp, y: number, seed: number): void {
  if (!planterStands(map, prop)) return;
  const { at: [x, z], yaw } = prop;
  const pot = POTS[hashOf(seed) % POTS.length]!, dark = pot.map((c) => c * FOOT) as [number, number, number], c = Math.cos(yaw), s = Math.sin(yaw);
  block(sink, x, y, z, 0.3, 0.02, 0.2, dark, yaw);
  block(sink, x, y + 0.02, z, 0.34, 0.13, 0.24, pot, yaw);
  block(sink, x, y + 0.14, z, 0.33, 0.015, 0.23, SOIL, yaw);
  // The rim is four boards around the soil.
  for (const m of [1, -1]) {
    block(sink, x - s * 0.12 * m, y + 0.14, z + c * 0.12 * m, 0.34 * RIM, 0.04, 0.025, pot, yaw);
    block(sink, x + c * 0.18 * m, y + 0.14, z + s * 0.18 * m, 0.025, 0.04, 0.24, pot, yaw);
  }
}
