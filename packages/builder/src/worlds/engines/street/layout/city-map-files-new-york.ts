// New York's baked map, settlement, transit lines and road traffic plan, as one module.
import map from "@noopolis/registry/cities/new-york/map.json" with { type: "json" };
import settled from "@noopolis/registry/cities/new-york/settled.json" with { type: "json" };
import transit from "@noopolis/registry/cities/new-york/transit.json" with { type: "json" };
import traffic from "@noopolis/registry/cities/new-york/traffic.json" with { type: "json" };
import type { CityMapFile } from "./city-map-format.ts";
import type { CityMapFiles, SettledMap } from "./city-map-settled.ts";
import type { BakedCityTrafficFile } from "./city-traffic-format.ts";
import type { CityTransitFile } from "./city-transit-format.ts";

export const files: CityMapFiles = {
  map: map as CityMapFile, settled: settled as SettledMap, transit: transit as CityTransitFile,
  traffic: traffic as BakedCityTrafficFile,
};
