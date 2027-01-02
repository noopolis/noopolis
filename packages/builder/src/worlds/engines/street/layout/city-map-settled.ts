import type { OpeningDetailStream } from "./city-opening-details.ts";
// What settling a city map's buildings (city-map-settle.ts) changes, worked out once from the baked map and kept
// beside it (cities/<id>/settled.json, written by `node scripts/city-map-settle.ts <id>`): a few dozen buildings
// rehomed, hidden, lifted or cut back. Decoding applies it instead of settling some seventeen thousand buildings on
// every page and worker that opens the city; a map it was not worked out from is settled as it decodes.
import type { MapBuilding } from "./city-map-buildings.ts";
import type { CityMapFile } from "./city-map-format.ts";
import type { CityRoofsFile } from "./city-map-roof-model.ts";
import type { CityYardsFile } from "./city-map-yards.ts";
import type { BakedCityTrafficFile } from "./city-traffic-format.ts";
import type { CityTransitFile } from "./city-transit-format.ts";

// Plot bounds to address, local origin, frontage angle, shops, domus/reconstruction flags, space rings in cm,
// and pre-baked compact plan fields (k=planKind, u=room role chars, d=flat cm doors, h=hole index pairs, c=cm courts).
export interface HousePlotRow {
  id: string;
  cx: number;
  cz: number;
  degrees: number;
  shops: boolean;
  domus?: boolean;
  reconstructed?: boolean;
  spaces: Record<string, number[]>;
  k?: string;
  u?: string;
  d?: number[];
  h?: number[];
  c?: number[];
}
export type HousePlots = Record<string, HousePlotRow>;

/** A city's baked files: the map, what settling its buildings changes, and optional baked transit/traffic plans. */
export interface CityMapFiles { map: CityMapFile; settled: SettledMap; transit?: CityTransitFile; traffic?: BakedCityTrafficFile; roofs?: CityRoofsFile; houses?: HousePlots; yards?: CityYardsFile; openingDetail?: OpeningDetailStream }

// The fields settling changes, each as it ends up (null: removed).
const FIELDS = ["rings", "box", "centre", "base", "hidden", "outline", "parts", "partOf"] as const;
type Field = (typeof FIELDS)[number];
export type SettledBuilding = { index: number } & { [K in Field]?: MapBuilding[K] | null };

export interface SettledMap {
  // The map it was worked out from: its building count and the length of its ring data.
  buildings: number;
  ringData: number;
  changes: SettledBuilding[];
}


export type BuildingSnapshot = { [K in Field]?: MapBuilding[K] | undefined };

function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (!sameValue(a[i], b[i])) return false;
  return true;
}

/** The changes from the buildings as decoded (`before`) to the same buildings settled (`after`). */
export function settledChanges(before: readonly BuildingSnapshot[], after: readonly MapBuilding[], ringData: number): SettledMap {
  const changes: SettledBuilding[] = [];
  after.forEach((building, index) => {
    const was = before[index];
    const change: SettledBuilding = { index };
    for (const field of FIELDS)
      if (!sameValue(was?.[field], building[field])) Object.assign(change, { [field]: building[field] ?? null });
    if (Object.keys(change).length > 1) changes.push(change);
  });
  return { buildings: after.length, ringData, changes };
}

/** Settles decoded buildings by kept changes; false (changing nothing) when they were worked out from another map. */
export function applySettled(buildings: MapBuilding[], settled: SettledMap, ringData: number): boolean {
  if (settled.buildings !== buildings.length || settled.ringData !== ringData) return false;
  for (const { index, ...change } of settled.changes) {
    const building = buildings[index];
    if (!building) continue;
    for (const [field, value] of Object.entries(change)) {
      if (value === null) Reflect.deleteProperty(building, field);
      else Object.assign(building, { [field]: value });
    }
  }
  return true;
}
