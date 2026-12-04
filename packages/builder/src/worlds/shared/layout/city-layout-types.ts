import type { Person, Team } from "@noopolis/model";
import type { BuildingLayout } from "./building-layout.ts";
import type { Point3 } from "./street-turns.ts";

export interface FloorRoom { type: string; name: string; people: Person[]; child?: boolean }
export interface FloorPlan { rooms: FloorRoom[]; floors: FloorRoom[][]; bedrooms: number; desks: number }
export interface EmptyPlan { rooms: never[]; floors: never[][] }
export type PlacePlan = FloorPlan | BuildingLayout | EmptyPlan;
// What floorPlan reads from a place. Callers pass a city place or a hand-built hall.
export interface FloorPlace { kind: string; members: Person[]; use?: string | undefined; name?: string | undefined; cityArchitecture?: string | undefined }

export interface CityPlace {
  id: string;
  name: string;
  kind: string;
  use: string;
  members: Person[];
  district: string;
  plan: PlacePlan;
  x: number;
  z: number;
  side: number;
  lotWidth?: number;
  facadeVariant?: number;
  shell?: ParcelShell;
  entrance?: Point3;
  attachedLeft?: boolean;
  attachedRight?: boolean;
  group?: Team;
  cityArchitecture?: string;
  childSkin?: string | null;
}
export interface CityDistrict { id: string; name: string; places: CityPlace[]; bounds: [number, number, number, number] }
export interface CityFrontage { side: number; plots: number[]; civicX: number }
export interface CityBlock {
  district: CityDistrict;
  homes: CityPlace[];
  civic: CityPlace[];
  x: number;
  z: number;
  frontages: CityFrontage[];
  layout: string;
  canalBlock?: CanalBlock;
}
export interface CityLayout {
  id: string;
  layout?: string;
  places: Map<string, CityPlace>;
  districts: Map<string, CityDistrict>;
  architecture: string;
  blocks: CityBlock[];
  xs: number[];
  zs: number[];
  width: number;
  depth: number;
  gap: number;
  channelX: number;
  channelWidth: number;
  bounds: [number, number, number, number];
  canal: boolean;
  canalBelt?: CanalBelt;
}

export interface ParcelShell {
  readonly width: number;
  readonly depth: number;
  base: number;
  readonly height: number;
  first: number;
  end: number;
}

export interface CanalBand {
  name: string;
  z: number;
  left: number;
  right: number;
  crossings: number[];
}

export interface CanalFrontage {
  side: number;
  quay: number;
  facade: number;
  alleyX: number;
  gardenZ: number;
  inland: number;
}

export interface CanalBlock {
  left: number;
  right: number;
  fronts: CanalFrontage[];
}

export interface CanalBelt {
  canals: CanalBand[];
  park?: { left: number; right: number; z: number };
  alleys: boolean;
}
