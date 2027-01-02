import type { AxisView, Vec3 } from "../../../shared/layout/index.ts";
import { castsIntoView, parallelDistance, type TileBox } from "../../../shared/three/index.ts";
import type { MapBuilding } from "../layout/city-map-data.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";

// Ordinary houses only. Landmarks can reach well beyond their registered plot.
export function openingHouse(view: AxisView, sun: Vec3 | undefined, house: MapBuilding): boolean {
  const [l, r, n, f] = house.box;
  const span = (r - l + f - n + house.top - house.base) * view.scale;
  if (span * (globalThis.devicePixelRatio || 1) < 1 && !sun) return false;
  const box: TileBox = [l - 1.5, r + 1.5, n - 1.5, f + 1.5];
  const floor = GROUND_Y - 1, top = GROUND_Y + house.top + 2;
  return parallelDistance(view, box, floor, top, false) !== undefined || !!sun && castsIntoView(view, sun, box, floor, top);
}
