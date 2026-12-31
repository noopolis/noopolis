// What a real roof is made of (city-map-roof-model.ts reads, bakes and measures it): its files, planes and pieces.
import type { Point2 } from "./street-path-types.ts";

/** A city's baked roofs, packages/registry/cities/<id>/roofs.json beside its map (scripts/city-map-bake-roofs.ts): the
 *  credit the model's licence asks for, the buildings with a real roof (delta-coded indices into the map's buildings)
 *  and each one's roof in their order, as `readRoofModel` reads it. */
export interface CityRoofsFile { attribution: string; buildings: number[]; data: number[] }

/** A roof plane: its height `h` over (x, z), rising `gx` and `gz` a unit along x and z. */
export interface RoofPlane { h: number; x: number; z: number; gx: number; gz: number }
/** Planes whose lowest is the roof, over the whole footprint or within a convex region (counter-clockwise). */
export interface RoofPiece { planes: RoofPlane[]; region?: Point2[]; paint?: RoofPaint }
/** What a piece is laid with where the roof was surveyed: a cover (shared/three/roof-cover-chunks.ts) and its colour. */
export interface RoofPaint { cover: number; color: readonly [number, number, number] }
export interface RoofModel {
  pieces: RoofPiece[];
  // A raw fit tolerates small sample offsets. After closing rounding seams, the
  // wall must change height at the same edge that clips the rendered roof.
  edgeSlack?: number;
  // A flat roof under the pieces where they leave the footprint uncovered, or 0 when they cover it all.
  base: number;
}

/** A city's surveyed roof faces, packages/registry/cities/<id>/roof-faces.json (city-map-real-roofs.ts). */
export interface RealRoofsFile extends CityRoofsFile {
  /** The step the planes' slopes are written in. */
  slope: number;
  /** Each piece's cover and colour, in the order of the pieces (`roofPaint` reads one; 0: none known). */
  paint: number[];
  /** Buildings and parts without surveyed faces that stay as mapped (a spire, a dome, a house the survey lacks), the
   *  cover of each, and those of them that end in a point. */
  kept: number[];
  keptPaint: number[];
  pointed: number[];
  /** Courtyards of the map the survey shows built over: building and ring, pair by pair. */
  filled: number[];
  /** Mapped roofs and upper storeys with nothing under them: the height each now starts at (building and height, pair by
   *  pair, in REGION_STEPs), the posts it stands on (x, z and height, in REGION_STEPs), and those the survey shows nothing of. */
  floors?: number[];
  posts?: number[];
  gone?: number[];
  /** The buildings the map lacks: each one's rings, delta-coded in REGION_STEPs. Their roofs follow the others'. */
  extra: number[][][];
  /** Those of them that stand over a path or a track through a mapped house: which one, the house, and the height the
   *  gate leaves open (in REGION_STEPs), three by three. */
  gates?: number[];
  /** Church towers whose top photos show, each with its building and then, stage by stage, the height it starts at, half
   *  its width (both in TOWER_STEPs) and what it is made of (TOWER_MADE). */
  towers?: number[][];
  /** What street photos show of the fronts (surveyed-fronts.ts): building and front, pair by pair. */
  fronts?: number[];
  /** Its old houses: one character a building, `0` for one that is no old house, else the place of its kind in `kinds`.
   *  A kind is what is left of the stucco (surveyed-fronts.ts Stucco), or OLD_NEWER or OLD_UNSEEN. */
  oldFronts?: { kinds: number[]; houses: string };
  /** The colour of their walls: building and colour (0xRRGGBB), pair by pair. */
  walls?: number[];
  /** The colour of the walls of each building in `extra`, in its order. */
  extraWalls?: number[];
  /** The arches of passages that a street photo shows: building, middle of one mouth and of the other (x, z), width, the
   *  heights at which the arch starts and ends, and the floor and the top of the building over it, ten by ten (in
   *  TOWER_STEPs). A width of 0 is a flat bridge. */
  arches?: number[];
  /** Where the windows of such fronts stand: building, width of a window column, height of the ground floor and of the
   *  storeys over it (in TOWER_STEPs), four by four. */
  grids?: number[];
  /** Where balconies hang on them: building, edge, window columns and floors as bits (MapBuilding), four by four. */
  balconies?: number[];
  /** How low and how high each roof reaches over its walls, in RANGE_STEPs, pair by pair in the order of the roofs: it
   *  takes seconds to work out for a whole city. */
  ranges?: number[];
}
export const RANGE_STEP = 0.001, TOWER_STEP = 0.01;

export const planeAt = (p: RoofPlane, x: number, z: number): number => p.h + p.gx * (x - p.x) + p.gz * (z - p.z);

/** The lowest of some planes over (x, z): a piece's roof there, whether or not its region holds the point. */
export const lowest = (planes: readonly RoofPlane[], x: number, z: number): number => {
  let h = Infinity;
  for (const p of planes) h = Math.min(h, planeAt(p, x, z));
  return h;
};
