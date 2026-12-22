// The surveyed roofs of a city's buildings (its open city model), put on after the map is settled: settling, and with
// it every building's number in a cropped map, never depends on them, so a saved home stays in its own house.
import { CITY_UNIT } from "@noopolis/model";
import type { MapBuilding } from "./city-map-buildings.ts";
import { ROOF_SHAPES, type CityMapFile } from "./city-map-format.ts";

export function measureBuildings(buildings: readonly MapBuilding[], { height, eave, roof }: NonNullable<CityMapFile["buildings"]["measured"]>): void {
  for (const b of buildings) {
    const top = (height[b.index] ?? 0) / 10 / CITY_UNIT, edge = (eave[b.index] ?? 0) / 10 / CITY_UNIT;
    if (top <= b.base) continue;
    Object.assign(b, { mapped: b.top, top, roof: ROOF_SHAPES[roof[b.index] ?? 0] ?? "unknown" });
    if (edge > 0) b.eave = Math.min(top, Math.max(b.base + 0.4, edge));
  }
}
