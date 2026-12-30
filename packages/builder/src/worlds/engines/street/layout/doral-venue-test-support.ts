// The measured Doral for tests: its own map over the plain city's settlement, with its configuration and builders.
import map from "@noopolis/registry/cities/doral-detailed/map.json" with { type: "json" };
import { setCityMapFiles } from "#city-maps";
import { chooseCityData, provideMeasuredCity } from "./city-data-choice.ts";
import { files as plain } from "./city-map-files-doral.ts";
import type { CityMapFile } from "./city-map-format.ts";
import { doralVenue } from "./doral-venue.ts";

/** From here on this test file lays out the measured Doral; chooseCityData(null) lets go of it. */
export function useMeasuredDoral(): void {
  setCityMapFiles("doral-detailed", { ...plain, map: map as CityMapFile });
  provideMeasuredCity(doralVenue);
  chooseCityData(true);
}
