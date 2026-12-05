// What settling the map's buildings (amsterdam-map-settle.ts) changes, worked out once from the baked map and kept
// beside it (amsterdam-map-settled.json, written by `node scripts/amsterdam-map-settle.ts`): a few dozen buildings
// rehomed, hidden, lifted or cut back. Decoding applies it instead of settling some seventeen thousand buildings on every
// page and worker that opens Amsterdam; a map it was not worked out from is settled as it decodes.
import kept from "./amsterdam-map-settled.json" with { type: "json" };
import type { MapBuilding } from "./amsterdam-map-buildings.ts";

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

export const keptSettlement = kept as SettledMap;

/** The changes from the buildings as decoded (`before`) to the same buildings settled (`after`). */
export function settledChanges(before: readonly MapBuilding[], after: readonly MapBuilding[], ringData: number): SettledMap {
  const changes: SettledBuilding[] = [];
  after.forEach((building, index) => {
    const was = before[index];
    const change: SettledBuilding = { index };
    for (const field of FIELDS)
      if (JSON.stringify(was?.[field]) !== JSON.stringify(building[field])) Object.assign(change, { [field]: building[field] ?? null });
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
