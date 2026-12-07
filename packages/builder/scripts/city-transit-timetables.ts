// Researched operator timetable metadata and per-city bake options for scripts/city-transit-bake.ts.
// Sources and service details are documented in docs/cities/<id>/transit.md.
import { AMSTERDAM_TIMETABLES, BERLIN_TIMETABLES, BERLIN_UNDERGROUND_STATIONS, FLORENCE_TIMETABLES } from "./city-transit-timetables-europe.ts";
import { PARIS_TIMETABLES } from "./city-transit-timetables-paris.ts";
import { TOKYO_TIMETABLES } from "./city-transit-timetables-tokyo.ts";
import type {
  CityLineTimetable,
  CityTransitBakeOptions,
  StopNameRule,
  SubwayEntranceMode,
} from "./city-transit-timetable-types.ts";

export type { CityLineTimetable, CityTransitBakeOptions, StopNameRule, SubwayEntranceMode };

export const CITY_TIMETABLES: Readonly<Record<string, readonly CityLineTimetable[]>> = {
  berlin: BERLIN_TIMETABLES,
  amsterdam: AMSTERDAM_TIMETABLES,
  florence: FLORENCE_TIMETABLES,
  paris: PARIS_TIMETABLES,
  tokyo: TOKYO_TIMETABLES,
};

export const CITY_TRANSIT_OPTIONS: Readonly<Record<string, CityTransitBakeOptions>> = {
  amsterdam: {
    stopNameRules: [{ pattern: "^Amsterdam,\\s*" }],
    ignoreStopPatterns: ["^spoor\\s+\\d"],
  },
  berlin: {
    stopNameRules: [
      { pattern: "^Berlin\\s+" },
      { pattern: "\\bstr\\.", flags: "gi", replace: "straße" },
      { pattern: "\\s*\\(tief\\)$" },
      { pattern: "\\s*\\(Invalidenstraße\\)$" },
      { pattern: "/(Memhardstraße|Gontardstraße|Dircksenstraße|Grunerstraße|Washingtonplatz)$" },
    ],
    stopKeyRules: [{ pattern: "^(s\\+u|s|u)\\s+" }],
    undergroundStations: BERLIN_UNDERGROUND_STATIONS,
  },
  paris: {
    stopNameRules: [
      { pattern: "\\s*\\(RER\\)$" },
      { pattern: "^Paris Austerlitz$", replace: "Gare d'Austerlitz" },
    ],
  },
  tokyo: {
    stopNameRules: [{ pattern: "\\s*〈[^〉]*〉", flags: "g" }],
    ignoreStopPatterns: ["番線"],
    stripStationSuffix: true,
    romanizedNameTag: "name:ja-Latn",
    subwayEntrances: "stop",
    allowOffOutlineUnderground: true,
  },
};
