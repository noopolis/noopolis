// Garden kit types (layout layer: zero three.js, zero city names). A garden is planned from per-house inputs
// (court size, wealth, use, attested features) into beds, paths, plants, water and sculpture, each with the basis
// of its choice. Local metres: x, z as in the house plan; a Rect is [left, right, near, far] = [x0, x1, z0, z1].
import type { MapBox as Rect } from "./city-map-buildings.ts";
import type { Point2 } from "../../../shared/layout/index.ts";

export type { Rect };
/** attested: a source places it. reconstructed: chosen by analogy or by the footprint. hypothesis: a published reading we cannot test. */
export type Basis = "attested" | "reconstructed" | "hypothesis";
export type GardenMode = "ornamental" | "production" | "reused";
export type CropKind = "kitchen" | "orchard" | "vineyard";
export type Wealth = "modest" | "comfortable" | "rich";
export type Corner = "NE" | "NW" | "SE" | "SW";
export type Side = "N" | "S" | "E" | "W";

/** The record format of the archaeology standard: one field each, so a missing field shows as empty. */
export interface GardenRecord {
  object: string; context: string; date: string; location: string; scale: string; material: string; pose: string;
  surviving: string; repairs: string; source: string; uncertainty: string;
}
export interface Provenance { basis: Basis; source: string; note?: string }

/** Where a feature sits, in compass terms of the house. The input's compass says which court side each point faces. */
export type Anchor =
  | { corner: Corner; inset?: number }
  | { side: Side; t: number; inset?: number }
  | { centre: true; dx?: number; dz?: number }
  /** Beside the pool, past one of its two ends (1 or -1 along its long axis). */
  | { poolEnd: 1 | -1 };

export type FeatureKind =
  | "pool" | "gutter" | "statuette" | "herm" | "relief-post" | "bust" | "sundial" | "oscillum" | "mask" | "pinax" | "table";

export interface AttestedFeature {
  id: string;
  kind: FeatureKind;
  anchor: Anchor;
  provenance: Provenance;
  record?: GardenRecord;
  /** Free-standing items name their shape (dog and boar, boy on pedestal). */
  shape?: string;
  /** Pool size in metres [along the long axis, across]. Reconstructed when no source gives it. */
  size?: [number, number];
}

export interface AttestedPlant {
  id: string;
  species: Species;
  anchor: Anchor;
  provenance: Provenance;
  record?: GardenRecord;
  staked?: boolean;
}

export interface DoorSpot { id: string; at: Point2; width: number }
export interface GardenInput {
  /** House plot id plus the space id, e.g. r6-i16-p7/f. */
  id: string;
  kind: "peristyle" | "garden";
  /** Open court inside the colonnade line (or walled garden floor). */
  court: Rect;
  /** The room ring of the space, so wall-mounted pieces find a wall. */
  ring: Point2[];
  wealth: Wealth;
  mode: GardenMode;
  /** Sub-kind for production or reused gardens (kitchen vegetables, fruit orchard, staked vineyard). */
  cropKind?: CropKind;
  /** Which local direction each compass side lies in, e.g. N: [1, 0]. */
  compass: Record<Side, Point2>;
  doors: DoorSpot[];
  features: AttestedFeature[];
  /** Individual plants placed at recorded root-cavity locations (e.g. Polybius NW fig and edge cavities). */
  attestedPlants?: readonly AttestedPlant[];
  /** Optional attested planting provenance (e.g. Jashemski root cavities) overriding the default analogy basis. */
  plantingProvenance?: Provenance;
  /** When true, do not synthesize an unattested pool even in a wealthy court. */
  noGeneratedPool?: boolean;
  /** A paved, unplanted end of the court (stair forecourt), e.g. the raised west end of the Golden Cupids. */
  apron?: { side: Side; depth: number; provenance: Provenance };
  /** Seeds the layout: the same input and seed always give the same garden. */
  seed: string;
}

export type Species = "laurel" | "myrtle" | "oleander" | "acanthus" | "ivy" | "box" | "cypress" | "rose" | "pomegranate"
  | "fig" | "olive" | "vine" | "cabbage" | "onion";
export type PlantClass = "ground" | "shrub" | "tree" | "vine" | "crop";

export interface Bed {
  id: string; ring: Point2[]; rect: Rect; shape: "plain" | "chamfered" | "apsed"; row: boolean;
  provenance: Provenance;
}
export interface Plant {
  id: string; bed: string; species: Species; cls: PlantClass; at: Point2; radius: number; height: number;
  /** Bare trunk height: the eye-level view passes under the crown. */
  trunk: number; staked?: boolean; provenance: Provenance;
}
export interface Path { id: string; rect: Rect; kind: "walk" | "lane" | "ring" | "gutter" | "cross"; provenance: Provenance }
export interface Basin { id: string; rect: Rect; rim: number; provenance: Provenance; record?: GardenRecord }
export interface Piece {
  id: string; kind: FeatureKind; shape: string; mount: "free" | "hung" | "wall";
  /** Free: the plinth centre. Hung: the point on the colonnade line. Wall: the point on the wall. */
  at: Point2; /** Direction the front faces. */ facing: Point2; height: number;
  footprint: Rect; provenance: Provenance; record?: GardenRecord;
}
export interface GardenPlan {
  id: string; kind: GardenInput["kind"]; mode: GardenMode; cropKind?: CropKind; wealth: Wealth; court: Rect; planted: Rect;
  apron?: { rect: Rect; provenance: Provenance };
  paths: Path[]; beds: Bed[]; plants: Plant[]; basins: Basin[]; pieces: Piece[];
  /** Rectangles kept free of anything above ground cover: door lanes and the stair axis. */
  lanes: Rect[];
}
