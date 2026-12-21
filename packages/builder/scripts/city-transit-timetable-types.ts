// Shared timetable specification and bake-option types for scripts/city-transit-*.ts.
export interface CityLineTimetable {
  /** OSM route tag(s) to match (e.g. ["light_rail", "train"] or ["tram"]). */
  osmRoutes: readonly string[];
  /** OSM route `ref` tag (e.g. "S5", "U6", "M1", "100", "2"). */
  ref: string;
  /** Stable slug id for the baked line (e.g. "s5", "u6", "m1", "bus-100", "tram-2"). */
  id: string;
  /** Display name (e.g. "S5 Stadtbahn", "Tram 2"). */
  name: string;
  mode: "train" | "subway" | "tram" | "bus" | "ferry";
  colour: string;
  operator: string;
  underground?: boolean;
  headway: { peak: number; offPeak: number; night?: number };
  dwellSeconds: number;
  hours: { from: string; to: string };
  speedKmh: number;
  capacity: number;
  vehicleModel: string;
  /** Optional stop substring selecting a specific in-extent run when a route crosses the map twice. */
  preferStop?: string;
}

export type SubwayEntranceMode = "hub" | "stop" | "none";

import type { UndergroundProfile } from "../src/worlds/engines/street/layout/city-transit-format.ts";

export interface StopNameRule {
  /** RegExp pattern matched against a stop name during cleanup. */
  pattern: string;
  /** RegExp flags (defaults to `"i"`). */
  flags?: string;
  /** Replacement string (defaults to `""`). */
  replace?: string;
}

export interface UndergroundPlatformSpec {
  id: string;
  lineId: string;
  profile: UndergroundProfile;
  /** OSM platform way id when directly mapped in OSM, for exact centre/length/axis measurement. */
  osmPlatformWayId?: number;
  /** Real depth below street level in metres (positive downward). */
  depthMetres: number;
  /** Fallback / verified platform length in metres when OSM platform polygon is absent. */
  lengthMetres: number;
  /** Platform clear width in metres. */
  widthMetres: number;
  /** Rolling-stock car width in metres. */
  carWidthMetres: number;
  /** Typical train length in cars. */
  carCount: number;
  /** Island platform (tracks on both sides) vs side platform. */
  island: boolean;
  /** Lateral offset from platform centreline to each adjacent track centreline in metres. */
  trackOffsetMetres: number;
  /** Architectural wall tile colour for this platform hall. */
  tileColour?: string;
}

export interface UndergroundStationSpec {
  id: string;
  hubKey: string;
  name: string;
  mezzanineDepthMetres: number;
  hasTurnstiles?: boolean;
  signAccent?: string;
  signLabel?: string;
  /** Search radius (scene units) around the station centre for OSM railway=subway_entrance nodes. */
  entranceRadiusUnits?: number;
  /** Primary platform id whose axis defines the excavation frame orientation. */
  primaryPlatformId?: string;
  platforms: readonly UndergroundPlatformSpec[];
}

export interface CityTransitBakeOptions {
  /** Surveyed rail nodes extending a clipped surface service to its platform stopping position. */
  surfaceRailTerminals?: Readonly<Record<string, { from: [number, number]; to: [number, number] }>>;
  /** Per-city stop-name cleanup rules applied in order before generic whitespace trimming. */
  stopNameRules?: readonly StopNameRule[];
  /** Per-city rules applied before deduplicating consecutive stops and grouping station hubs. */
  stopKeyRules?: readonly StopNameRule[];
  /** Extra case-insensitive RegExp patterns for local platform/track labels that are not stop names. */
  ignoreStopPatterns?: readonly string[];
  /** Strip a trailing " Station" suffix when OSM English translations append it to station names. */
  stripStationSuffix?: boolean;
  /** Additional OSM tag for romanized stop names when `name` is non-Latin (e.g. "name:ja-Latn"). */
  romanizedNameTag?: string;
  /** How `railway=subway_entrance` nodes are baked: `"hub"` (default, top-level entrances), `"stop"` (per-stop entrance), or `"none"`. */
  subwayEntrances?: SubwayEntranceMode;
  /** Allow underground runs to stay joined across brief off-outline detours between in-extent stops. */
  allowOffOutlineUnderground?: boolean;
  /** Underground rapid-transit stations to bake with full multi-level platform, depth and entrance geometry. */
  undergroundStations?: readonly UndergroundStationSpec[];
}
