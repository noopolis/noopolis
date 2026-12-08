// Shapes shared by the street layout modules. Coordinates are [x, y, z].
import type { Point2, StreetEdge, StreetGraph, StreetNode } from "../../../shared/layout/street-paths-graph.ts";
import type { Point3 } from "../../../shared/layout/street-turns.ts";
import type { StreetParkingBay } from "./street-parking.ts";
import type { TransitHub } from "./street-transit-hub.ts";

export type { Point2, Point3 };
export type Transform = (point: Point3) => Point3;
export type PathEdge = StreetEdge;
export type PathNode = StreetNode;
export type PathGraph = StreetGraph;

export interface RoadSection {
  id: string;
  label: string;
  kind: string;
  points: Point3[];
  halfWidth: number;
  /** A walkway's walkable width in scene units, when known; navigation lanes keep to it. */
  walkWidth?: number;
  lanes?: number;
  surface?: string;
}

export interface StreetPort {
  walk: Point3;
  drive?: Point3;
  parkingArea?: string;
}

export interface StreetStop {
  id: string;
  city?: string;
  walk: Point3;
  ride: Point3;
  forecourt?: boolean;
  station?: boolean;
  hub?: string;
}

export type StreetStops = Record<string, StreetStop[]>;

export interface LampSurface {
  p: Point3[];
  l: number;
  r: number;
  n: number;
  f: number;
  dx: number;
  dz: number;
  y: number;
  pavement: boolean;
  rgb: number[];
  winding: number;
  finish: string;
}

export interface StreetLamp {
  id: string;
  base: Point3;
  center: Point3;
  emission: Point3;
  radius: number;
  ground?: number;
  local?: StreetLamp;
  toWorld?: Transform;
  surfaces?: LampSurface[];
  era?: string;
  falloff?: number;
}

export interface StreetNetwork {
  walk: PathGraph;
  road: PathGraph;
  bike?: PathGraph;
  track: PathGraph;
  river: PathGraph;
  ports: Map<string, StreetPort>;
  parking: Map<string, StreetParkingBay>;
  lamps: StreetLamp[];
  roads: RoadSection[];
  walkways: RoadSection[];
  stops: StreetStops;
  gate?: Point3;
  gateLanes?: Point3[];
  parkingArea?: string;
  roman?: boolean;
  roadHeight?: (x: number, z: number) => number;
  hub?: TransitHub;
}
