import type { CityBuildingMaterials } from "./city-materials.ts";

const materials = new Map<string, CityBuildingMaterials>();

export const cityBuildingMaterials = (city: string): CityBuildingMaterials | undefined => materials.get(city);

export async function loadRomeMaterials(): Promise<void> {
  const { romeBuildings } = await import("./skin-rome-materials.ts");
  materials.set("rome", { buildings: romeBuildings });
}

export async function loadPompeiiMaterials(): Promise<void> {
  const { pompeiiBuildings, pompeiiFinishSites, pompeiiPalette } = await import("./skin-pompeii-materials.ts");
  materials.set("pompeii", { buildings: pompeiiBuildings, sites: pompeiiFinishSites, defaults: { palette: pompeiiPalette } });
}
