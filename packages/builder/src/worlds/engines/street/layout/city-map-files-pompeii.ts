// Pompeii's baked map and settlement, as one module: Node loads it at once, browsers as a chunk.
import houses from "@noopolis/registry/cities/pompeii/house-plots.json" with { type: "json" };
import map from "@noopolis/registry/cities/pompeii/map.json" with { type: "json" };
import settled from "@noopolis/registry/cities/pompeii/settled.json" with { type: "json" };
import type { CityMapFile } from "./city-map-format.ts";
import type { CityMapFiles, HousePlots, SettledMap } from "./city-map-settled.ts";

export const files: CityMapFiles = { houses: houses as unknown as HousePlots, map: map as CityMapFile, settled: settled as SettledMap };
