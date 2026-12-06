// Researched operator timetable metadata and per-city bake options for scripts/city-transit-bake.ts.
// Sources and service details are documented in docs/cities/<id>/transit.md.
import { AMSTERDAM_TIMETABLES, BERLIN_TIMETABLES, FLORENCE_TIMETABLES } from "./city-transit-timetables-europe.ts";
import { PARIS_TIMETABLES } from "./city-transit-timetables-paris.ts";
import { TOKYO_TIMETABLES } from "./city-transit-timetables-tokyo.ts";
import type { CityLineTimetable, CityTransitBakeOptions, SubwayEntranceMode } from "./city-transit-timetable-types.ts";

export type { CityLineTimetable, CityTransitBakeOptions, SubwayEntranceMode };

export const CITY_TIMETABLES: Readonly<Record<string, readonly CityLineTimetable[]>> = {
  berlin: BERLIN_TIMETABLES,
  amsterdam: AMSTERDAM_TIMETABLES,
  florence: FLORENCE_TIMETABLES,
  paris: PARIS_TIMETABLES,
  tokyo: TOKYO_TIMETABLES,
};

export const CITY_TRANSIT_OPTIONS: Readonly<Record<string, CityTransitBakeOptions>> = {
  tokyo: {
    stripStationSuffix: true,
    romanizedNameTag: "name:ja-Latn",
    subwayEntrances: "stop",
    allowOffOutlineUnderground: true,
  },
};
