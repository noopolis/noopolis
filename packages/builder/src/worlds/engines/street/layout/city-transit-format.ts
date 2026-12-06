// Baked real-city public transport lines (packages/registry/cities/<id>/transit.json), produced once from
// OpenStreetMap route relations by scripts/city-transit-bake.ts. The app never fetches OpenStreetMap at run time.
// Coordinates are scene units (CITY_UNIT metres each), quantised to 1/MAP_QUANTUM, matching map.json.
import { CITY_UNIT, MAP_QUANTUM } from "@noopolis/model";
import { decodeRuns, encodeRun, MAP_ATTRIBUTION } from "./city-map-format.ts";

export { CITY_UNIT, MAP_QUANTUM, MAP_ATTRIBUTION, encodeRun, decodeRuns };
export const CITY_TRANSIT_VERSION = 1;

export const BAKED_TRANSIT_MODES = ["bus", "tram", "subway", "train", "ferry"] as const;
export type BakedTransitMode = (typeof BAKED_TRANSIT_MODES)[number];

export interface BakedTransitHeadway {
  peak: number;
  offPeak: number;
  night?: number | undefined;
}

export interface BakedTransitStop {
  id: string;
  name: string;
  /** Scene coordinates [x, z] in CITY_UNIT, quantised to 1/MAP_QUANTUM. */
  at: readonly number[];
  /** Optional street-level entrance [x, z] (e.g. OSM railway=subway_entrance) for underground stops. */
  entrance?: readonly number[] | undefined;
  /** Optional platform/stop dwell override in seconds. */
  dwellSeconds?: number | undefined;
}

export interface BakedTransitEntrance {
  id: string;
  /** Transfer hub / station name this entrance serves. */
  name: string;
  /** Primary rapid-transit mode served at this portal ("subway" or "train"). */
  mode: "subway" | "train";
  /** Scene coordinates [x, z] in CITY_UNIT, quantised to 1/MAP_QUANTUM. */
  at: readonly number[];
  /** Optional OSM entrance label / exit number. */
  label?: string | undefined;
}

export interface BakedTransitLine {
  id: string;
  ref: string;
  name: string;
  mode: string;
  colour: string;
  operator?: string | undefined;
  /** True when this alignment runs in tunnel inside the city extent. */
  underground?: boolean | undefined;
  stops: BakedTransitStop[];
  /** Delta-coded [x, z] polyline along the real OSM tracks or streets (encodeRun format). */
  path: number[];
  /** Optional per-vertex OSM layer (-1 tunnel, 0 surface, >= 1 bridge/viaduct) for mixed alignments. */
  layers?: number[] | undefined;
  headway: BakedTransitHeadway;
  dwellSeconds: number;
  hours: { from: string; to: string };
  speedKmh: number;
  capacity: number;
  vehicleModel: string;
}

export interface CityTransitFile {
  version: number;
  attribution: string;
  city: string;
  unit: number;
  origin: readonly number[];
  lines: BakedTransitLine[];
  /** Optional real OSM underground station entrances (e.g. Metro / RER portals). */
  entrances?: BakedTransitEntrance[] | undefined;
}

export interface DecodedTransitStop {
  id: string;
  name: string;
  at: [number, number];
  entrance?: [number, number] | undefined;
  dwellSeconds?: number | undefined;
}

export interface DecodedTransitEntrance {
  id: string;
  name: string;
  mode: "subway" | "train";
  at: [number, number];
  label?: string | undefined;
}

export interface DecodedTransitLine extends Omit<BakedTransitLine, "path" | "stops" | "mode"> {
  mode: BakedTransitMode;
  stops: DecodedTransitStop[];
  points: [number, number][];
}

export interface CityTransit {
  city: string;
  attribution: string;
  lines: DecodedTransitLine[];
  entrances?: DecodedTransitEntrance[] | undefined;
}

export interface SessionTransitLineMeta {
  id: string;
  ref: string;
  name: string;
  mode: string;
  colour: string;
  vehicleModel: string;
  capacity: number;
  underground?: boolean | undefined;
}

export interface SessionTransitHubMeta {
  name: string;
  at: [number, number, number];
}

/** Decodes a baked CityTransitFile into scene-unit polylines. */
export function decodeCityTransit(file: CityTransitFile): CityTransit {
  const entrances: DecodedTransitEntrance[] | undefined = file.entrances?.map((e) => ({
    id: e.id,
    name: e.name,
    mode: e.mode,
    at: [e.at[0] ?? 0, e.at[1] ?? 0],
    ...(e.label ? { label: e.label } : {}),
  }));
  return {
    city: file.city,
    attribution: file.attribution,
    lines: file.lines.map((line) => {
      const stops: DecodedTransitStop[] = line.stops.map((s) => ({
        id: s.id,
        name: s.name,
        at: [s.at[0] ?? 0, s.at[1] ?? 0],
        ...(s.entrance ? { entrance: [s.entrance[0] ?? 0, s.entrance[1] ?? 0] as [number, number] } : {}),
        ...(s.dwellSeconds !== undefined ? { dwellSeconds: s.dwellSeconds } : {}),
      }));
      const mode: BakedTransitMode = (BAKED_TRANSIT_MODES as readonly string[]).includes(line.mode)
        ? (line.mode as BakedTransitMode)
        : "bus";
      return {
        ...line,
        mode,
        stops,
        points: decodeRuns(line.path)[0] ?? stops.map((s) => s.at),
      };
    }),
    ...(entrances?.length ? { entrances } : {}),
  };
}
