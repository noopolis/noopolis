// Trump National Doral, Miami's baked map and settlement, as one module: Node loads it at once, browsers as a chunk.
import map from "@noopolis/registry/cities/doral/map.json" with { type: "json" };
import settled from "@noopolis/registry/cities/doral/settled.json" with { type: "json" };
import traffic from "@noopolis/registry/cities/doral/traffic.json" with { type: "json" };
import type { BakedCityTrafficFile } from "./city-traffic-format.ts";
import type { CityMapFile } from "./city-map-format.ts";
import type { CityMapFiles, SettledMap } from "./city-map-settled.ts";

export const files: CityMapFiles = { map: map as CityMapFile, settled: settled as SettledMap, traffic: traffic as BakedCityTrafficFile };
