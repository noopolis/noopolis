// A building of the decoded Amsterdam map (city-map-data.ts), in scene units.
import type { BuildingStatus, BuildingUse, RoofShape } from "./city-map-format.ts";
import type { RoofModel, RoofPaint } from "./city-map-roof-model.ts";
import type { Point2 } from "./street-path-types.ts";
import type { FrontGrid } from "./surveyed-fronts.ts";

export type MapRings = Point2[][];
export type MapBox = [left: number, right: number, near: number, far: number];
/** One stage of a tower's top: where it starts (units above the ground), half its width there, and what it is made of;
 *  "open" is a stone storey with louvres behind columns. */
export interface TowerLevel { height: number; half: number; made: (typeof TOWER_MADE)[number] }
export const TOWER_MADE = ["stone", "open", "copper", "gilt"] as const;

/** The opening of a passage under a building, as street photos show it: the middle of each of its two mouths, how wide it
 *  is, and the heights over the street where its arch starts and ends. */
export interface PassageArch { mouths: readonly Point2[]; width: number; spring: number; crown: number }

export interface MapBuilding {
  index: number;
  // The outer ring counter-clockwise in x/z, then its courtyards.
  rings: MapRings;
  use: BuildingUse;
  roof: RoofShape;
  // Roof top, optional measured roof eave (<= top), and underside, in units above the ground.
  top: number;
  eave?: number;
  // The top the map gave before a survey replaced it: which houses count as homes and addresses still goes by it.
  mapped?: number;
  base: number;
  year: number;
  name?: string;
  // Provenance status when supplied by the map (historical cities).
  status?: BuildingStatus;
  centre: Point2;
  box: MapBox;
  // An outline its parts draw instead (never drawn itself), with those parts; or the outline a part belongs to.
  outline?: true;
  parts?: number[];
  partOf?: number;
  // Drawn nowhere: it lies across or inside buildings the map draws (city-map-settle.ts).
  hidden?: true;
  // Its real roof, from the city's 3D building model (city-map-roof-model.ts); without one the view guesses it.
  roofModel?: RoofModel;
  // What most of its surveyed roof is laid with; a surveyed dome or spire without a model takes it whole.
  cover?: RoofPaint;
  // What stands over its walls when it is a church tower known from photos, from the walls' top up.
  tower?: readonly TowerLevel[];
  // What a street photo shows of its front (surveyed-fronts.ts).
  front?: number;
  stucco?: number;
  arch?: PassageArch;
  grid?: FrontGrid;
  /** Where a photo shows balconies, wall by wall: the edge of its first ring, and as bits the window columns from that edge's first corner
   *  and the floors from the first floor up. */
  balconies?: readonly { edge: number; columns: number; floors: number }[];
  // The colour of its walls in that photo.
  paint?: readonly [number, number, number];
  // A train shed: a roof of steel and glass high over the tracks, with no walls or windows (city-map-data.ts).
  shed?: true;
}
