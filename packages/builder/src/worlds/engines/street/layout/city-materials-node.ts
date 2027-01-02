import { pompeiiBuildings, pompeiiFinishSites, pompeiiPalette } from "./skin-pompeii-materials.ts";
import { romeBuildings } from "./skin-rome-materials.ts";
import type { CityBuildingMaterials } from "./city-materials.ts";

const materials = new Map<string, CityBuildingMaterials>([
  ["rome", { buildings: romeBuildings }],
  ["pompeii", { buildings: pompeiiBuildings, sites: pompeiiFinishSites, defaults: { palette: pompeiiPalette } }],
]);

export const cityBuildingMaterials = (city: string): CityBuildingMaterials | undefined => materials.get(city);
