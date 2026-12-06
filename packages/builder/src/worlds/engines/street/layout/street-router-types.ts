// Shapes of the street router and its transit schedules. Coordinates are [x, y, z] scene metres.
import type { RailService } from "@noopolis/model";
import type { SampledPath, StreetEdge, StreetGraph, StreetPaths } from "../../../shared/layout/street-paths-graph.ts";
import type { StreetParkingBay } from "./street-parking.ts";
import type { Point3, StreetStop } from "./street-path-types.ts";


// A cached shortest-path search from a start point over one graph.
export type Search = (graph: StreetGraph, at: Point3) => StreetPaths;

// One visit of a line at a signed stop. A rail line visits a middle stop twice, once per direction.
export type TransitVisit = {
  id: string;
  city?: string;
  walk: Point3;
  ride: Point3;
  forecourt?: boolean;
  physicalId: string;
  path: SampledPath;
  distance: number;
  stations?: number[][];
};

export type TransitLineRecord = {
  id: string;
  area: string;
  terminal: string;
  stops: TransitVisit[];
  length: number;
  depot?: { stop: string; stalls: number[][] };
};

// The line, board, alight and stop a passenger asks for. Anything left out is chosen.
export interface TransitRequest { line?: string | undefined; board?: string | undefined; alight?: string | undefined }

export interface TransitJourney {
  line: TransitLineRecord;
  board: TransitVisit;
  alight: TransitVisit;
  rideDistance: number;
  cost: number;
  access: SampledPath;
  egress: SampledPath;
}

// Where one waiting passenger stands, and the walk from the curb to it. The first place has no walk.
export interface TransitSeat { at: Point3; distance: number; path?: Pick<SampledPath, "atDistance"> | null | undefined }

export interface TransitSchedule {
  lines: TransitLineRecord[];
  journey(from: string | null | undefined, to: string | null | undefined, requested?: TransitRequest): TransitJourney | null;
  queueAt(stop: StreetStop, index?: number, individual?: boolean): TransitSeat | undefined;
}

// A curbside bay as a plain object type, so it fits readers that index a bay by field name.
export type RouteBay = { [Field in keyof StreetParkingBay]: StreetParkingBay[Field] };
export interface RouteOptions { vehicleId?: unknown; fromParking?: unknown; toParking?: unknown }
export interface RouteService { id: string; mode: string; path: SampledPath }

/** A through-track that scenery trains cross a map on, one at a time, stopping at its station (city-map-trains.ts). */
export interface SceneryTrain extends RouteService {
  // The services departing on this track in turn, and whether they run from the path's end back to its start.
  services: readonly RailService[];
  reverse: boolean;
  // Where a stopping train's middle halts along the path (the station's platforms), in units from the path's start.
  stop: number;
  // Metres per unit, so a train is drawn at its real length on this map.
  unit: number;
  // Ticks between departures on this track; a run with its stop takes less.
  headway: number;
  // Dead-end terminal station (e.g. Firenze SMN): train arrives from start, brakes to stop, dwells, and reverses back out.
  terminus?: boolean;
}

// Routes a traveller between two physical sites. `null` means no route exists.
export interface StreetRoute {
  (from: string, to: string, mode?: string, options?: RouteOptions): SampledPath | null;
  parking(site: string, vehicleId?: unknown, occupiedIds?: Set<string>): RouteBay | null;
  parkingSpaces(site: string): RouteBay[];
  residentScale: number;
  readonly railLines: TransitLineRecord[];
  readonly busLines: TransitLineRecord[];
  transitJourney(mode: string | undefined, from: string | null | undefined, to: string | null | undefined, requested?: TransitRequest): TransitJourney | null;
  transitQueue(mode: string | undefined, stop: StreetStop, index?: number): TransitSeat | undefined;
  waitingPlace(mode: string | undefined, stop: StreetStop, index?: number): TransitSeat | undefined;
  busJourney(from: string | null | undefined, to: string | null | undefined, requested?: TransitRequest): TransitJourney | null;
  busQueue(stop: StreetStop, index?: number): TransitSeat | undefined;
  walkways: StreetEdge[];
  services: RouteService[];
}
