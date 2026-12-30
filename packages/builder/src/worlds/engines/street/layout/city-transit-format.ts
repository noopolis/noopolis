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
  /** True for an off-map portal where a corridor line leaves the map. */
  edge?: boolean | undefined;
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

/** Metro loading gauge profile (e.g. small-profile 2.30 m vs large-profile 2.65 m). */
export type UndergroundProfile = "small" | "large";

export interface BakedStationEntrance {
  id: string;
  ref?: string | undefined;
  name?: string | undefined;
  /** Exact OSM street-level entrance coordinates [x, z] in scene units. */
  at: readonly number[];
  /** Heading (radians, atan2(dz, dx)) descending into the station. */
  yaw: number;
  wheelchair?: boolean | undefined;
}

export interface BakedStationPlatform {
  id: string;
  lineId: string;
  lineRef: string;
  colour: string;
  profile: UndergroundProfile;
  /** OSM underground level tag (e.g. -2, -3, -5). */
  level: number;
  /** Real rail/platform depth below street level in metres (positive downward). */
  depthMetres: number;
  /** Real mapped platform length in metres. */
  lengthMetres: number;
  /** Real platform width in metres. */
  widthMetres: number;
  /** Real rolling-stock car width in metres (e.g. 2.30 small profile, 2.65 large profile). */
  carWidthMetres: number;
  /** Typical train consist length in cars. */
  carCount: number;
  /** Platform centre [x, z] in scene units. */
  center: readonly number[];
  /** Platform longitudinal heading in radians (atan2(dz, dx)). */
  yaw: number;
  /** True for island platform with tracks on both sides; false for side platforms. */
  island: boolean;
  /** Lateral offset from platform centreline to each adjacent track centreline in metres. */
  trackOffsetMetres: number;
  /** Optional architectural wall tile colour for this hall. */
  tileColour?: string | undefined;
}

export interface BakedStationLevel {
  index: number;
  name: string;
  kind: "mezzanine" | "platform";
  /** Floor depth below street level in metres (positive downward). */
  depthMetres: number;
  /** Ceiling depth below street level in metres (positive downward, less than depthMetres). */
  ceilingMetres: number;
  /** Platform ids visible/primary on this cutaway level. */
  platformIds: readonly string[];
}

export interface BakedUndergroundStation {
  id: string;
  /** Matching transit hub id (e.g. "hub-alexanderplatz"). */
  hubId: string;
  name: string;
  /** Station centre [x, z] in scene units. */
  center: readonly number[];
  /** Primary excavation frame heading in radians (atan2(dz, dx)). */
  yaw: number;
  /** Outer excavation footprint ring [[x, z], ...] in scene units (CCW). */
  footprint: readonly (readonly number[])[];
  /** Deepest excavation floor depth below street in metres. */
  depthMetres: number;
  /** Mezzanine / ticket hall floor depth below street in metres. */
  mezzanineDepthMetres: number;
  /** False for proof-of-payment networks (ticket machines + validators), true for gated networks. */
  hasTurnstiles?: boolean | undefined;
  /** Signboard accent colour (e.g. "#005aa0"). */
  signAccent?: string | undefined;
  /** Short network badge letter(s) on street entrances and signs (e.g. "U", "M"). */
  signLabel?: string | undefined;
  entrances: readonly BakedStationEntrance[];
  platforms: readonly BakedStationPlatform[];
  levels: readonly BakedStationLevel[];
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

/** Compact placed stop entry: [formChar, cx, cz, fx, fz, wx, wz]. */
export type BakedPlacedStopEntry = readonly (string | number)[];

/** Pre-solved transit stop placements stored in transit.json so opening a city skips runtime solving. */
export interface BakedPlacedStops {
  scale: number;
  cacheKey: string;
  buildings: number;
  ways: number;
  rails: number;
  trees: number;
  outline: number;
  stops: readonly (BakedPlacedStopEntry | null)[];
  entrances?: Readonly<Record<string, readonly number[]>> | undefined;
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
  /** Optional baked underground rapid-transit stations with real depths, platforms and entrances. */
  stations?: BakedUndergroundStation[] | undefined;
  /** Optional pre-solved stop placements for the full uncropped map at RESIDENT_SCALE. */
  placedStops?: BakedPlacedStops | undefined;
}

export interface DecodedTransitStop {
  id: string;
  name: string;
  at: [number, number];
  entrance?: [number, number] | undefined;
  dwellSeconds?: number | undefined;
  /** True for synthetic boundary portals added when clipping a line to a cropped map area. */
  edge?: boolean | undefined;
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

export interface DecodedStationEntrance extends Omit<BakedStationEntrance, "at"> {
  at: [number, number];
}

export interface DecodedStationPlatform extends Omit<BakedStationPlatform, "center"> {
  center: [number, number];
}

export interface DecodedUndergroundStation extends Omit<BakedUndergroundStation, "center" | "footprint" | "entrances" | "platforms"> {
  center: [number, number];
  footprint: [number, number][];
  entrances: DecodedStationEntrance[];
  platforms: DecodedStationPlatform[];
}

export interface CityTransit {
  city: string;
  attribution: string;
  lines: DecodedTransitLine[];
  entrances?: DecodedTransitEntrance[] | undefined;
  stations?: DecodedUndergroundStation[] | undefined;
  placedStops?: BakedPlacedStops | undefined;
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

const pointPair = (point: readonly number[] | undefined): boolean =>
  Array.isArray(point) && point.length === 2 && point.every(Number.isFinite);

// Validate each baked line before decoding its length-prefixed path or placing its stops.
function canDecodeLine(line: BakedTransitLine): boolean {
  if (!line?.id || !Array.isArray(line.stops) || line.stops.length < 2 || !Array.isArray(line.path)) return false;
  const count = line.path[0];
  if (line.path.length && (!Number.isSafeInteger(count) || count! < 2 ||
      line.path.length !== 1 + count! * 2 || !line.path.every(Number.isFinite))) return false;
  return line.stops.every(stop => typeof stop?.name === "string" && typeof stop.id === "string" && !!stop.id &&
    pointPair(stop.at) && (!stop.entrance || pointPair(stop.entrance)));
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
  const stations: DecodedUndergroundStation[] | undefined = file.stations?.map((st) => ({
    ...st,
    center: [st.center[0] ?? 0, st.center[1] ?? 0],
    footprint: st.footprint.map((p) => [p[0] ?? 0, p[1] ?? 0] as [number, number]),
    entrances: st.entrances.map((e) => ({ ...e, at: [e.at[0] ?? 0, e.at[1] ?? 0] })),
    platforms: st.platforms.map((p) => ({ ...p, center: [p.center[0] ?? 0, p.center[1] ?? 0] })),
  }));
  return {
    city: file.city,
    attribution: file.attribution,
    lines: (file.lines ?? []).filter(canDecodeLine).map((line) => {
      const stops: DecodedTransitStop[] = line.stops.map((s) => ({
        id: s.id,
        name: s.name,
        at: [s.at[0] ?? 0, s.at[1] ?? 0],
        ...(s.entrance ? { entrance: [s.entrance[0] ?? 0, s.entrance[1] ?? 0] as [number, number] } : {}),
        ...(s.dwellSeconds !== undefined ? { dwellSeconds: s.dwellSeconds } : {}),
        ...(s.edge ? { edge: true } : {}),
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
    ...(stations?.length ? { stations } : {}),
    ...(file.placedStops ? { placedStops: file.placedStops } : {}),
  };
}
