// What settling a city's baked map changes, worked out afresh: the map decoded unsettled against the same map settled
// here. scripts/city-map-settle.ts keeps it in the city's settled.json; city-map-settled.test.ts checks the kept one
// still matches.
import { cityMapFiles } from "#city-maps";
import { decodeCityMap } from "./city-map-data.ts";
import { settledChanges, type CityMapFiles, type SettledBuilding, type SettledMap } from "./city-map-settled.ts";

export function cityMapSettlement(id: string, files: CityMapFiles | undefined = cityMapFiles(id)): SettledMap {
  if (!files) throw new Error("No baked map for " + id);
  // Diff pre-terrain buildings so terrain seating (which runs after settling) is not baked into `base` without `top`.
  let flat: CityMapFiles = files;
  if (files.map.terrain) {
    const map = { ...files.map };
    delete map.terrain;
    flat = { ...files, map };
  }
  const before = decodeCityMap(id, flat, "none").buildings, after = decodeCityMap(id, flat, "here").buildings;
  return settledChanges(before, after, files.map.buildings.rings.length);
}

/** The changes to buildings `from` up to `to`, as that page counts them; a reference outside it is left unchanged. */
export function pageChanges(changes: readonly SettledBuilding[], from: number, to: number): SettledBuilding[] {
  const own = (index: number): boolean => index >= from && index < to;
  return changes.filter((change) => own(change.index)).flatMap((change): SettledBuilding[] => {
    const out: SettledBuilding = { ...change, index: change.index - from };
    if (typeof change.partOf === "number") {
      if (own(change.partOf)) out.partOf = change.partOf - from;
      else delete out.partOf;
    }
    if (Array.isArray(change.parts)) out.parts = change.parts.filter(own).map((part) => part - from);
    return Object.keys(out).length > 1 ? [out] : [];
  });
}
