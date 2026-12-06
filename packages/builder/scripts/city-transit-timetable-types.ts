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

export interface CityTransitBakeOptions {
  /** Strip a trailing " Station" suffix when OSM English translations append it to station names. */
  stripStationSuffix?: boolean;
  /** Additional OSM tag for romanized stop names when `name` is non-Latin (e.g. "name:ja-Latn"). */
  romanizedNameTag?: string;
  /** How `railway=subway_entrance` nodes are baked: `"hub"` (default, top-level entrances), `"stop"` (per-stop entrance), or `"none"`. */
  subwayEntrances?: SubwayEntranceMode;
  /** Allow underground runs to stay joined across brief off-outline detours between in-extent stops. */
  allowOffOutlineUnderground?: boolean;
}
