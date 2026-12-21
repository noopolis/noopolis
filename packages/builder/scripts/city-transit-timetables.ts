// Researched operator timetable metadata and per-city bake options for scripts/city-transit-bake.ts.
// Sources and service details are documented in docs/cities/<id>/transit.md.
import { AMSTERDAM_TIMETABLES, BERLIN_TIMETABLES, BERLIN_UNDERGROUND_STATIONS, FLORENCE_TIMETABLES } from "./city-transit-timetables-europe.ts";
import { BUENOS_AIRES_ALMAGRO_TIMETABLES } from "./city-transit-timetables-buenos-aires.ts";
import { PARIS_TIMETABLES } from "./city-transit-timetables-paris.ts";
import { TOKYO_TIMETABLES } from "./city-transit-timetables-tokyo.ts";
import { AMSTERDAM_NDSM_TIMETABLES, BERLIN_ZEHLENDORF_TIMETABLES, NEW_YORK_TIMETABLES } from "./city-transit-timetables-remakes.ts";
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
  "new-york": NEW_YORK_TIMETABLES,
  "berlin-zehlendorf": BERLIN_ZEHLENDORF_TIMETABLES,
  "amsterdam-ndsm": AMSTERDAM_NDSM_TIMETABLES,
  "buenos-aires-almagro": BUENOS_AIRES_ALMAGRO_TIMETABLES,
};

export const CITY_TRANSIT_OPTIONS: Readonly<Record<string, CityTransitBakeOptions>> = {
  amsterdam: {
    stopNameRules: [{ pattern: "^Amsterdam,\\s*" }],
    ignoreStopPatterns: ["^spoor\\s+\\d"],
  },
  "amsterdam-ndsm": {
    stopNameRules: [{ pattern: "^Amsterdam,\\s*" }],
    ignoreStopPatterns: ["^spoor\\s+\\d"],
  },
  "berlin-zehlendorf": {
    stopNameRules: [
      { pattern: "^Berlin\\s+" },
      { pattern: "\\bstr\\.", flags: "gi", replace: "straße" },
    ],
    stopKeyRules: [{ pattern: "^(s\\+u|s|u)\\s+" }],
  },
  "new-york": {
    // OSM files platforms with their services ("(B,D,F,M)") and the A, C and E passage under the Times Square name.
    stopNameRules: [
      { pattern: "^(42nd Street - Times Square|Times Square - 42nd Street) \\(A,C,E\\)$", replace: "42nd Street - Port Authority Bus Terminal" },
      { pattern: "^Lexington Avenue-53rd Street$", replace: "53rd Street - Lexington Avenue" },
      { pattern: "^East 24th Street & Park Avenue$", replace: "East 42nd Street & Park Avenue" },
      { pattern: "\\s*\\([^)]*\\)$" },
    ],
    subwayEntrances: "stop",
    allowOffOutlineUnderground: true,
  },
  berlin: {
    // The clipped route begins at the west end of the island. The next mapped rail node centres an eight-car train.
    surfaceRailTerminals: { jannowitzbrucke: { from: [592.4, 194.9], to: [613.4, 207] } },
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
