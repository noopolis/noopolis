import type { BuildingFinishes } from "../../../shared/layout/index.ts";

export interface CityBuildingMaterials {
  buildings: ReadonlyMap<string, BuildingFinishes>;
  sites?: readonly (readonly [string, number, number])[];
  defaults?: BuildingFinishes;
}
