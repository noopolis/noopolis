// Berlin's baked map, settlement, transit lines and road traffic plan, as one module.
import map from "@noopolis/registry/cities/berlin/map.json" with { type: "json" };
import settled from "@noopolis/registry/cities/berlin/settled.json" with { type: "json" };
import transit from "@noopolis/registry/cities/berlin/transit.json" with { type: "json" };
import traffic from "@noopolis/registry/cities/berlin/traffic.json" with { type: "json" };
import type { CityMapFile } from "./city-map-format.ts";
import type { CityMapFiles, SettledMap } from "./city-map-settled.ts";
import type { BakedCityTrafficFile } from "./city-traffic-format.ts";
import type { CityTransitFile } from "./city-transit-format.ts";

export const files: CityMapFiles = {
  map: map as CityMapFile, settled: settled as SettledMap, transit: transit as CityTransitFile,
  traffic: traffic as BakedCityTrafficFile,
};
