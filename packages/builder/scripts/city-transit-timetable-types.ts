// Shared timetable specification type for scripts/city-transit-timetables.ts and city-transit-split.ts.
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
