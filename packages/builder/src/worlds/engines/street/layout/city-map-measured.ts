// The surveyed roofs of a city's buildings (its open city model), put on after the map is settled: settling, and with
// it every building's number in a cropped map, never depends on them, so a saved home stays in its own house.
import { CITY_UNIT } from "@noopolis/model";
import type { MapBuilding } from "./city-map-buildings.ts";
import { ROOF_SHAPES, type CityMapFile } from "./city-map-format.ts";
import { ringArea } from "../../../shared/layout/footprint-geometry.ts";
import { footprintOverlap } from "../../../shared/layout/footprint-overlap.ts";

const OWN_ROOFS = new Set(["pyramidal", "dome", "round"]);

/** Whether a building has a shape of its own (a church with its tower, a dome, a spire, a station hall). A survey
 *  knows it as a box or misses its tower, so it keeps its mapped shape and can only grow to its true total height. */
export const ownShape = (b: MapBuilding): boolean => b.use === "church" || b.use === "station" || !!b.shed || OWN_ROOFS.has(b.roof);

export function measureBuildings(buildings: readonly MapBuilding[], { height, eave, roof }: NonNullable<CityMapFile["buildings"]["measured"]>): void {
  for (const b of buildings) {
    const top = (height[b.index] ?? 0) / 10 / CITY_UNIT, edge = (eave[b.index] ?? 0) / 10 / CITY_UNIT, own = ownShape(b);
    if (top <= b.base || (own && top <= b.top)) continue;
    Object.assign(b, { mapped: b.top, top });
    if (own) continue;
    b.roof = ROOF_SHAPES[roof[b.index] ?? 0] ?? "unknown";
    if (edge > 0) b.eave = Math.min(top, Math.max(b.base + 0.4, edge));
  }
  keepRooftops(buildings);
}

const mappedTop = (b: MapBuilding): number => b.mapped ?? b.top;

/** A survey takes a low rooftop part for the roof around it, and level with that roof the part would vanish in it. A part
 *  mapped higher than the part it stands on still stands out of it by as much. */
function keepRooftops(buildings: readonly MapBuilding[]): void {
  for (const whole of buildings) {
    if (!whole.outline || !whole.parts || whole.parts.length < 2) continue;
    // The lowest first, so a part on a part stands on its final height.
    const parts = whole.parts.flatMap((index) => buildings[index] ?? []).filter((b) => !b.hidden).sort((a, b) => mappedTop(a) - mappedTop(b));
    for (const part of parts) for (const around of parts) {
      const out = mappedTop(part) - mappedTop(around);
      if (out <= 1e-4) break;
      if (part.top > around.top + 1e-4 || footprintOverlap(part.rings, around.rings) < 0.5 * ringArea(part.rings[0] ?? [])) continue;
      Object.assign(part, { mapped: mappedTop(part), top: around.top + out });
    }
  }
}
