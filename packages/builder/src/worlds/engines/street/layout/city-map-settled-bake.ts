// What settling a city's baked map changes, worked out afresh: the map decoded unsettled against the same map settled
// here. scripts/city-map-settle.ts keeps it in the city's settled.json; city-map-settled.test.ts checks the kept one
// still matches.
import { cityMapFiles } from "#city-maps";
import { decodeCityMap } from "./city-map-data.ts";
import { settledChanges, type CityMapFiles, type SettledMap } from "./city-map-settled.ts";

export function cityMapSettlement(id: string, files: CityMapFiles | undefined = cityMapFiles(id)): SettledMap {
  if (!files) throw new Error("No baked map for " + id);
  const before = decodeCityMap(id, files, "none").buildings, after = decodeCityMap(id, files, "here").buildings;
  return settledChanges(before, after, files.map.buildings.rings.length);
}
