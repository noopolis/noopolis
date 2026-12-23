// A city's streets as its open street survey measured them (packages/registry/cities/<city>/street.json index and
// street/<col>_<row>.json tiles): every surfaced area with its material, the kerb stones, tree pits, road markings and
// what stands on the pavement. Tile coordinates are tile-local integer centimetres; a ring or line holds its first
// point and then the step to each next one. The row letters differ from the parked vehicles' so one file can hold both.
import { unpackShift, type ShiftGrid } from "./city-survey-shift.ts";
import type { Point2 } from "./street-path-types.ts";

/** What an area is paved with, in the file's order. */
export const SURVEY_MATERIALS = [
  "asphalt", "concrete", "mosaic", "small-sett", "large-sett", "pavers", "slabs", "stone-slabs", "granite-slabs", "large-slabs",
  "gravel", "sand", "green", "mixed",
] as const;
export type SurveyMaterial = (typeof SURVEY_MATERIALS)[number];
/** What an area is for, in the file's order. */
export const SURVEY_USES = ["road", "parking", "tram", "cycle", "walk", "driveway", "island", "green", "square"] as const;
export type SurveyUse = (typeof SURVEY_USES)[number];
/** What stands or lies at a point, in the file's order. */
export const SURVEY_OBJECTS = [
  "bollard", "bollard-chain", "mast", "signal", "sign", "column", "rack", "bench", "bin", "cabinet", "manhole", "gully",
  "lamp-top", "lamp-arm", "lamp-side", "lamp-double", "lamp-wall", "car", "stop", "shelter",
] as const;
export type SurveyObjectKind = (typeof SURVEY_OBJECTS)[number];

/** The cars parked at the kerb: their model file, length in metres and share of the street. A car's detail is its place
 *  here plus 8 times its paint, a rack's 1 and 2 for a bicycle on either side plus 4 times its look. */
export const PARKED_CARS = [
  { model: "hatchback", length: 4.28, share: .32 }, { model: "sedan", length: 4.7, share: .28 }, { model: "compact-hatchback", length: 4.05, share: .27 },
  { model: "van", length: 5.93, share: .13 },
] as const;

export interface CitySurveyIndexFile {
  readonly version: 1;
  readonly unit: number;
  readonly tileSize: number;
  readonly origin: readonly [left: number, near: number];
  /** The tiles that have a file, "<col>_<row>". */
  readonly tiles: readonly string[];
  /** The simulation's stops that the tiles draw at their place on the surveyed pavement. */
  readonly stops?: readonly string[];
  /** The map's trees that would stand in a real lane: their place in its list and, unless left out, where they stand (cm from the origin). */
  readonly trees?: readonly (readonly number[])[];
  readonly sources: readonly string[];
}

export interface CitySurveyTileFile {
  /** Areas: [[material, use, laying angle in mrad], outline, hole, ...]. */
  readonly a?: readonly (readonly (readonly number[])[])[];
  /** Kerbs, the raised side at their positive normal: [1 high, 2 lowered or 3 flush, x, z, dx, dz, ...]. */
  readonly e?: readonly (readonly number[])[];
  /** Tree pits' outlines. */
  readonly p?: readonly (readonly number[])[];
  /** Coloured coats of cycle lanes: [0 red or 1 green, x, z, dx, dz, ...]. */
  readonly c?: readonly (readonly number[])[];
  /** Outlines of white paint. */
  readonly m?: readonly (readonly number[])[];
  /** How far walkers, tram tracks and cars draw beside their simulated lines (city-survey-shift.ts). */
  readonly w?: readonly (readonly number[])[];
  readonly t?: readonly (readonly number[])[];
  readonly r?: readonly (readonly number[])[];
  /** Objects: [kind, x, z, yaw in mrad, detail]. */
  readonly o?: readonly (readonly number[])[];
}

export interface SurveyArea { readonly material: SurveyMaterial; readonly use: SurveyUse; readonly angle: number; readonly rings: readonly (readonly Point2[])[] }
export interface SurveyKerb { readonly rise: 1 | 2 | 3; readonly line: readonly Point2[] }
export interface SurveyObject { readonly kind: SurveyObjectKind; readonly at: Point2; readonly yaw: number; readonly detail: number }
export interface CitySurveyTile {
  /** Its north-west corner and side, in the map's units. */
  readonly corner: Point2;
  readonly size: number;
  readonly areas: readonly SurveyArea[];
  readonly kerbs: readonly SurveyKerb[];
  readonly pits: readonly (readonly Point2[])[];
  readonly coats: readonly { readonly green: boolean; readonly ring: readonly Point2[] }[];
  readonly marks: readonly (readonly Point2[])[];
  readonly objects: readonly SurveyObject[];
  readonly walkShift?: ShiftGrid;
  readonly trackShift?: ShiftGrid;
  readonly roadShift?: ShiftGrid;
}
export interface CitySurveyIndex {
  readonly unit: number;
  readonly tileSize: number;
  readonly origin: readonly [number, number];
  readonly tiles: ReadonlySet<string>;
  readonly stops: ReadonlySet<string>;
  /** Where the trees of the map stand that would be in a real lane, by their place in its list; null for one left out. */
  readonly trees: ReadonlyMap<number, Point2 | null>;
}

/** The numbers of a line from its points in centimetres. */
export function packLine(points: readonly Point2[]): number[] {
  const out: number[] = [];
  let x = 0, z = 0;
  for (const p of points) {
    out.push(p[0] - x, p[1] - z);
    [x, z] = p;
  }
  return out;
}

export const decodeSurveyIndex = (file: CitySurveyIndexFile): CitySurveyIndex =>
  ({ unit: file.unit, tileSize: file.tileSize, origin: file.origin, tiles: new Set(file.tiles), stops: new Set(file.stops),
    trees: new Map((file.trees ?? []).map(([tree = 0, x, z]) => [tree, x === undefined || z === undefined ? null
      : [file.origin[0] + x / (file.unit * 100), file.origin[1] + z / (file.unit * 100)]])) });

/** A tile's areas, kerbs and objects in the map's units. */
export function decodeSurveyTile(file: CitySurveyTileFile, index: CitySurveyIndex, column: number, row: number): CitySurveyTile {
  const scale = 1 / (index.unit * 100), left = index.origin[0] + column * index.tileSize, near = index.origin[1] + row * index.tileSize;
  const line = (packed: readonly number[], from = 0): Point2[] => {
    const points: Point2[] = [];
    let x = 0, z = 0;
    for (let i = from; i + 1 < packed.length; i += 2) {
      x += packed[i]!;
      z += packed[i + 1]!;
      points.push([left + x * scale, near + z * scale]);
    }
    return points;
  };
  return {
    corner: [left, near], size: index.tileSize,
    areas: (file.a ?? []).map(([head = [], ...rings]) => ({
      material: SURVEY_MATERIALS[head[0] ?? 0] ?? "asphalt", use: SURVEY_USES[head[1] ?? 0] ?? "road", angle: (head[2] ?? 0) / 1000,
      rings: rings.map((ring) => line(ring)),
    })),
    kerbs: (file.e ?? []).map((packed) => ({ rise: packed[0] === 1 ? 1 : packed[0] === 2 ? 2 : 3, line: line(packed, 1) })),
    pits: (file.p ?? []).map((ring) => line(ring)),
    coats: (file.c ?? []).map((packed) => ({ green: packed[0] === 1, ring: line(packed, 1) })),
    marks: (file.m ?? []).map((ring) => line(ring)),
    objects: (file.o ?? []).map(([kind = 0, x = 0, z = 0, yaw = 0, detail = 0]) => ({
      kind: SURVEY_OBJECTS[kind] ?? "mast", at: [left + x * scale, near + z * scale], yaw: yaw / 1000, detail,
    })),
    ...(file.w && { walkShift: unpackShift(file.w) }), ...(file.t && { trackShift: unpackShift(file.t) }), ...(file.r && { roadShift: unpackShift(file.r) }),
  };
}

export const EMPTY_SURVEY_TILE: CitySurveyTile = { corner: [0, 0], size: 1, areas: [], kerbs: [], pits: [], coats: [], marks: [], objects: [] };
