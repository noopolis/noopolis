// Amsterdam's baked map, settlement, transit lines, road traffic plan, real roofs, backyards and real street props.
import map from "@noopolis/registry/cities/amsterdam/map.json" with { type: "json" };
import settled from "@noopolis/registry/cities/amsterdam/settled.json" with { type: "json" };
import transit from "@noopolis/registry/cities/amsterdam/transit.json" with { type: "json" };
import traffic from "@noopolis/registry/cities/amsterdam/traffic.json" with { type: "json" };
import roofs from "@noopolis/registry/cities/amsterdam/roofs.json" with { type: "json" };
import yards from "@noopolis/registry/cities/amsterdam/yards.json" with { type: "json" };
import street from "@noopolis/registry/cities/amsterdam/street.json" with { type: "json" };
import type { CityMapFile } from "./city-map-format.ts";
import type { CityRoofsFile } from "./city-map-roof-model.ts";
import type { CityMapFiles, SettledMap } from "./city-map-settled.ts";
import type { CityStreetFile } from "./city-map-street.ts";
import type { CityYardsFile } from "./city-map-yards.ts";
import type { BakedCityTrafficFile } from "./city-traffic-format.ts";
import type { CityTransitFile } from "./city-transit-format.ts";

export const files: CityMapFiles = {
  map: map as CityMapFile, settled: settled as SettledMap, transit: transit as CityTransitFile,
  traffic: traffic as BakedCityTrafficFile, roofs: roofs as CityRoofsFile, yards: yards as CityYardsFile,
  street: street as CityStreetFile,
};
