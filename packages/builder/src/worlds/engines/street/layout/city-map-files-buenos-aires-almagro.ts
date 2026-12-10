// Almagro, Buenos Aires: its baked map and settlement, as one module: Node loads it at once, browsers as a chunk.
import map from "@noopolis/registry/cities/buenos-aires-almagro/map.json" with { type: "json" };
import settled from "@noopolis/registry/cities/buenos-aires-almagro/settled.json" with { type: "json" };
import type { CityMapFile } from "./city-map-format.ts";
import type { CityMapFiles, SettledMap } from "./city-map-settled.ts";

export const files: CityMapFiles = { map: map as CityMapFile, settled: settled as SettledMap };
