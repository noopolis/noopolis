// Shapes the world builder shares between its files.
import type { Person, Team } from "@noopolis/model";
import type { cityLayout } from "../../worlds/contract/index.ts";

export type CityLayout = ReturnType<typeof cityLayout>;
export type CityPlace = CityLayout extends { places: Map<string, infer Place> } ? Place : never;
export type CityDistrict = CityLayout extends { districts: Map<string, infer District> } ? District : never;

export const FACILITIES = ["school", "park", "mall", "restaurant", "cafe", "cinema", "gym", "clinic", "grocery"] as const;
export type Facility = (typeof FACILITIES)[number];
export type CityFacilities = Record<Facility, boolean>;
// The places a population edit asks for, each set to true.
export type FacilityChoices = Partial<Record<Facility, boolean>>;

// A saved population baseline: the generated design objects, kept to tell them apart from authored ones.
export interface PopulationRecords {
  version?: 1;
  agents?: Record<string, unknown>;
  teams?: Record<string, unknown>;
  facilities?: Record<string, unknown>;
  [field: string]: unknown;
}

// Generated members whose saved copy is unchanged and unreferenced, so a smaller population may remove them.
export interface AuthoredPopulation { mutable: Map<string, Team | Person>; records: PopulationRecords }

// Places a population edit must keep filled: the authored people count and empty authored homes and workplaces.
export interface PopulationSeats { people: number; homes: string[]; work: string[] }

export interface PopulationInfo {
  kind: string;
  houses: number;
  agents: number;
  minHouses: number;
  minAgents: number;
  supportsHouses: boolean;
  maxHouses: number;
  maxAgents: number;
  facilities: CityFacilities;
}

export interface Identity { id: string; name: string; n: number }
// Issues an id and a name no node of the project uses yet.
export type IdentityIssuer = (type: string, label: (n: number) => string) => Identity;

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

export const clock = (total: number): string =>
  String(Math.floor(total / 60)).padStart(2, "0") + ":" + String(total % 60).padStart(2, "0");
