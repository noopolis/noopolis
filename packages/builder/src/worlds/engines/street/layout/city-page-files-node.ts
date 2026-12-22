// A paged city's files in Node (docs/cities.md, "Paged cities"): its overview and pages read from the registry folder
// when first asked for.
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import type { CityOverviewFile } from "./city-overview-format.ts";
import type { RealRoofsFile } from "./city-map-real-roofs.ts";
import type { CityMapFiles } from "./city-map-settled.ts";

const require = createRequire(import.meta.url);
const pending = new Map<string, Promise<unknown>>();

function load<T>(path: string): Promise<T> {
  let known = pending.get(path) as Promise<T> | undefined;
  if (!known) {
    known = readFile(require.resolve("@noopolis/registry/cities/" + path), "utf8").then((text) => JSON.parse(text) as T);
    pending.set(path, known);
  }
  return known;
}

export const providePagedText: (name: string, text: string) => void = () => {};
export const pagedText: (name: string) => string | null = () => null;
export const loadCityOverviewFile = (id: string): Promise<CityOverviewFile> => load(id + "/overview.json");
export const loadCityRoofFaces = (id: string): Promise<RealRoofsFile> => load(id + "/roof-faces.json");
export const loadCityPageFiles = (id: string, key: string): Promise<CityMapFiles> => load(id + "/pages/" + key + ".json");
