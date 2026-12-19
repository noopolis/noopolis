import type { CitySolids, Material } from "../../../shared/layout/index.ts";
import { ancientColumnRow } from "./ancient-orders.ts";
import { ancientFrame } from "./ancient-frame.ts";
import { landmarkBaseY, prism, retainingPlinth } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import type { HallSpec } from "./pompeii-bath-halls.ts";
import { drawHallShells, drawParcelWalls } from "./pompeii-bath-hall-shells.ts";
import { COURT_COLUMN_SIDES, FORUM_HALLS } from "./pompeii-forum-baths.ts";
import { FORUM_SPACES, STABIAN_SPACES } from "./pompeii-bath-plod-spaces.ts";
import { STABIAN_BOWLING_STRIP, STABIAN_HALLS, STABIAN_PORTICO_RUNS } from "./pompeii-stabian-baths.ts";
import { POMPEII_LM as C } from "./skin-pompeii-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";

// Measured P-LOD axes for Stabian Baths (urn:p-lod:id:r7-i1-p8): east bath halls run ENE-WSW (-32 deg),
// while the west natatio wing aligns with Vicolo del Lupanare (-107.2 deg).
export const STABIAN_BATH_YAW = -32.0 * Math.PI / 180;
const STABIAN_WEST_YAW = -107.2 * Math.PI / 180;

// Simplified interior polygons strictly inside urn:p-lod:id:r7-i1-p8 (CC BY, p-lod.org).
const STABIAN_COURT: readonly Point2[] = [
  [-45.8, 44.1], [-39.9, 39.4], [-33.0, 50.8], [-41.3, 56.1], [-43.1, 51.7],
];

const wallColour = (h: HallSpec): Material => (h.upper === C.ochre ? C.ochre : C.plaster);

/** Stabian Baths (VII.1.8, urn:p-lod:id:r7-i1-p8): every surveyed room as a roofed hall round the sandy palaestra. */
export function drawStabianBaths(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], base = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, base, C.tuff);
  prism(m, outer, base, base + .12, C.tuff, C.travertine);
  const y = base + .12;

  // Open sandy palaestra court (space c) and angled open-air swimming pool (Natatio, space d).
  prism(m, STABIAN_COURT, y, y + .04, C.travertine, C.arenaSand);
  prism(m, STABIAN_BOWLING_STRIP, y + .04, y + .08, C.limestone, C.limestone);
  const nat = ancientFrame(m, [-45.60, 49.54], y, STABIAN_WEST_YAW);
  nat.box(0, 0, 0, 13.4, 6.8, .44, C.marble);
  nat.box(0, 0, .42, 12.0, 5.4, .12, C.water);

  // Three-sided Doric portico (space b); the west side is the bowling strip, so it has no colonnade.
  const portH = 2.05;
  for (const [a, c, count] of STABIAN_PORTICO_RUNS) ancientColumnRow(m, a, c, count, y, portH, .13, "doric", C.limestone, C.marbleShade);

  drawParcelWalls(m, outer, y, C.plaster);
  const top = drawHallShells(m, STABIAN_SPACES, STABIAN_HALLS, y, wallColour, outer);
  return Math.max(top, y + 4.05);
}

export function drawForumBaths(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0]!, base = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, base, C.tuff);
  prism(m, outer, base, base + .12, C.tuff, C.travertine);
  const y = base + .12;
  // Every surveyed room as a roofed hall; the court is a garden with a colonnade on three sides (Mau ch. XXVIII).
  drawParcelWalls(m, outer, y, C.tuffDark);
  const top = drawHallShells(m, FORUM_SPACES, FORUM_HALLS, y, wallColour);
  for (const [a, c, count] of COURT_COLUMN_SIDES) ancientColumnRow(m, a, c, count, y, 3.1 / 2.4, .1, "doric", C.limestone, C.marbleShade);
  return Math.max(top, y + 3.88);
}
