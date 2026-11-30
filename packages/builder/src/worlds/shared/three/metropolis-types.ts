import type { BuildingRoom } from "../layout/building-layout.ts";
import type { CityDistrict, CityPlace, FloorRoom, PlacePlan } from "../layout/city-layout.ts";
import type { PlanRoom } from "./interior-types.ts";

// A room of a metropolis building: furnished from a floor plan (a Roman house adds its sleepers), or taken from a
// nested building layout.
export type MetropolisRoom = FloorRoom | BuildingRoom | PlanRoom;
// A stack of households: one floor per household, or two storeys for a Roman house.
export interface ApartmentPlan { floors: MetropolisRoom[][] }
export type MetropolisPlan = PlacePlan | ApartmentPlan;

// The footprint and height of a building shell, in metres. Floors rest on `base`.
export interface MetropolisShell { width: number; depth: number; base: number; height: number }

// What a city place keeps in the metropolis: its layout fields, plan and the tower rank of a busy workplace.
export interface MetropolisPlace extends Omit<CityPlace, "plan"> {
  plan: MetropolisPlan;
  tower?: number | undefined;
}

// A destination: one household or workplace, on one floor of its building.
export interface MetropolisSite extends MetropolisPlace {
  building: MetropolisBuilding;
  floor: number;
}

// A building on a block. Its shell, variant and position come from the block grid.
export interface MetropolisBuilding extends MetropolisPlace {
  unitSites: MetropolisSite[];
  variant: number;
  shell: MetropolisShell;
}

// Up to four buildings around one street crossing.
export interface MetropolisBlock {
  district: string;
  sites: MetropolisBuilding[];
  x: number;
  z: number;
  width: number;
  depth: number;
}

export interface MetropolisLayout {
  id: string;
  places: Map<string, MetropolisSite>;
  buildings: Map<string, MetropolisBuilding>;
  // Every destination a person belongs to.
  memberships: Map<string, MetropolisSite[]>;
  districts: Map<string, CityDistrict>;
  blocks: MetropolisBlock[];
  canalX: number | null;
  canalWidth: number;
  streetWidth: number;
  // Left, right, back and front edges on the ground plane.
  bounds: [number, number, number, number];
}
