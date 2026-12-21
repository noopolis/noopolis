// Pompeii-only viewer text for sanctuaries whose identification is disputed. Gated by city id and the baked building name.
import { ringArea } from "../../../shared/layout/index.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { ISIS_ORIGIN } from "./pompeii-landmark-isis-plan.ts";

/** VIII.7.25 is an unnamed map sanctuary (P-LOD footprint 172 m2) beside the Temple of Isis. Current attribution: Asclepius. */
export const VIII725_RECORD_IDS: readonly string[] = ["viii725-statue-male", "viii725-statue-female"];

export const VIII725_TITLE = "Temple of Asclepius (VIII.7.25, disputed; older reading Zeus Meilichios or Jupiter)";
export const VIII725_WHAT =
  "Small podium temple at VIII.7.25. Identification disputed: Asclepius and Hygieia (park guide, 2024 report) or Zeus Meilichios / Jupiter and Juno with a Minerva bust (Mau 1899). Two terracotta statues and a bust were found in 1766";

export function isViii725(map: CityMap, b: MapBuilding): boolean {
  if (map.city !== "pompeii" || b.use !== "church" || b.name) return false;
  const area = ringArea(b.rings[0] ?? []);
  return area >= 24 && area <= 36 && Math.hypot(b.centre[0] - ISIS_ORIGIN[0], b.centre[1] - ISIS_ORIGIN[1]) < 25;
}

/** Replacement title for a Pompeii building with a disputed identification, or undefined. */
export function pompeiiSacredTitle(map: CityMap, b: MapBuilding): string | undefined {
  return isViii725(map, b) ? VIII725_TITLE : undefined;
}
