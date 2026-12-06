// The baked city maps in Node (the CLI, the folder server and tests): read at once. Browsers resolve #city-maps to
// city-maps-browser.ts, which downloads each city's map in a chunk of its own on first use.
import { files as amsterdam } from "./city-map-files-amsterdam.ts";
import type { CityMapFiles } from "./city-map-settled.ts";

const files: Readonly<Record<string, CityMapFiles>> = { amsterdam };

export const cityMapFiles = (id: string): CityMapFiles | undefined => files[id];
export function loadCityMapFiles(id: string): Promise<CityMapFiles> {
  const found = files[id];
  return found ? Promise.resolve(found) : Promise.reject(Error("No baked map for " + id + "."));
}
