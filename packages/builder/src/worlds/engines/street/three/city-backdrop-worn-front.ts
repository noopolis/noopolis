// What a building of the backdrop wears of a photographed front (layout/surveyed-fronts.ts): its style, its seed and
// where its windows stand.
import type { MapBuilding } from "../layout/city-map-data.ts";
import { frontStyle } from "../layout/facade-bays.ts";
import { frontSeed, oldGrid, paneOf, partFront, SHADER_GRID } from "../layout/surveyed-fronts.ts";
import { heightAt } from "./city-backdrop-roof-line.ts";
import type { WallShell } from "./city-backdrop-wall-pieces.ts";

export function wearFront(shell: WallShell, outline: MapBuilding, building: MapBuilding): void {
  const worn = partFront(outline, building);
  if (worn) Object.assign(shell, worn, worn.front && { style: frontStyle(worn.front), seed: frontSeed(shell.seed, worn.front), ...(paneOf(worn.front) && { pane: paneOf(worn.front) }) });
  if (worn?.stucco !== undefined && !worn.grid) {
    const heights = (building.rings[0] ?? []).map(([x, z]) => heightAt(shell, x, z) - shell.floor).sort((a, b) => a - b);
    shell.grid = oldGrid(heights[heights.length >> 1] ?? 0);
  }
  // Over a street the windows start with the first floor: no door opens in the air.
  if (building.arch) shell.grid = { bay: 1.2, storey: SHADER_GRID.storey, ...building.grid, ground: 0 };
}
