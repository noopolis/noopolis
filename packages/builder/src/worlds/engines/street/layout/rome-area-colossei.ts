// Clean travertine square polygon for Rome's Area Colossei (between the Temple of Venus and Roma east wall,
// Colossus Solis, Meta Sudans, Arch of Constantine and the Colosseum west apron), without shifting map.json cover indices.
import type { MapBox, MapRings } from "./city-map-buildings.ts";
import { boxOf } from "./city-map-plane.ts";
import type { Point2 } from "./street-path-types.ts";

// Bounded on the west strictly along the Temple of Venus and Roma east retaining wall ([185.0, 71.7] -> [170.9, 106.5]),
// tucked 0.2 u under the wall plinth so no bare earth shows and never entering the elevated temple podium interior.
export const AREA_COLOSSEI_RING: readonly Point2[] = [
  [184.8, 71.7],
  [193.5, 67.2],
  [216.0, 73.0],
  [234.0, 74.0],
  [238.5, 106.5],
  [226.0, 138.0],
  [193.5, 133.5],
  [177.0, 129.0],
  [169.5, 117.0],
  [170.7, 106.5],
];

/** Replaces the baked Area Colossei square ring in place so travertine paving spans the full Colosseum plaza. */
export function patchRomeAreaColossei(covers: { name?: string; rings: MapRings; box: MapBox }[]): void {
  const plaza = covers.find((c) => c.name === "Area Colossei");
  if (!plaza) return;
  const ring = AREA_COLOSSEI_RING.map(([x, z]): Point2 => [x, z]);
  plaza.rings = [ring];
  plaza.box = boxOf(ring);
}
