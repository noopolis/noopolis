// The overview of a paged city (docs/cities.md, "Paged cities"): the whole city drawn from afar in one small file,
// written by scripts/city-map-overview.ts from the baked pages and the city's blocks, and the list of its pages.
// Every block is one mass at the height most of its built ground has, every tall building stands on its own above
// it, and the water, the parks, the avenues and the rails are thinned to what reads from a kilometre up. Coordinates
// are scene units delta-coded as in map.json (city-map-format.ts).
import { decodeRuns, eachRun } from "./city-map-format.ts";
import type { MapBox } from "./city-map-buildings.ts";
import type { PageGrid } from "./city-pages.ts";
import type { Point2 } from "./street-path-types.ts";

export const CITY_OVERVIEW_VERSION = 1;

export interface CityOverviewFile {
  version: number;
  attribution: string;
  unit: number;
  origin: readonly number[];
  // The city's outline, one run.
  outline: number[];
  bounds: number[];
  // The page grid and the pages baked, by name, with their sizes in bytes.
  pages: { left: number; near: number; size: number; columns: number; rows: number; keys: string[]; bytes: number[] };
  // Block masses and tall buildings: one ring each (count first) and its height in decimetres.
  blocks: { rings: number[]; height: number[] };
  towers: { rings: number[]; height: number[] };
  water: { rings: number[] };
  // Parks and other green ground, one ring each.
  green: { rings: number[] };
  // Avenues and main roads: width in decimetres, one run each.
  roads: { width: number[]; points: number[] };
  // Rails: kind as in map.json (RAIL_KINDS), tunnelled ones left out, one run each.
  rails: { kind: number[]; points: number[] };
}

export interface OverviewMass { ring: Point2[]; top: number; box: MapBox }
export interface CityOverview {
  attribution: string;
  outline: Point2[];
  bounds: MapBox;
  grid: PageGrid;
  pages: ReadonlyMap<string, number>;
  blocks: OverviewMass[];
  towers: OverviewMass[];
  water: Point2[][];
  green: Point2[][];
  roads: { width: number; points: Point2[] }[];
  rails: { kind: number; points: Point2[] }[];
}

const box = (ring: readonly Point2[]): MapBox => {
  let l = Infinity, r = -Infinity, n = Infinity, f = -Infinity;
  for (const [x, z] of ring) [l, r, n, f] = [Math.min(l, x), Math.max(r, x), Math.min(n, z), Math.max(f, z)];
  return [l, r, n, f];
};

/** The overview decoded, heights in units (`unit` metres each). */
export function decodeOverview(file: CityOverviewFile): CityOverview {
  const metres = (dm: number): number => dm / 10 / file.unit;
  const masses = ({ rings, height }: { rings: number[]; height: number[] }): OverviewMass[] =>
    [...eachRun(rings)].map((ring, i) => ({ ring, top: metres(height[i] ?? 0), box: box(ring) }));
  const [l = 0, r = 0, n = 0, f = 0] = file.bounds;
  const { keys, bytes, ...grid } = file.pages;
  return {
    attribution: file.attribution, outline: decodeRuns(file.outline)[0] ?? [], bounds: [l, r, n, f], grid,
    pages: new Map(keys.map((key, i) => [key, bytes[i] ?? 0])),
    blocks: masses(file.blocks), towers: masses(file.towers),
    water: decodeRuns(file.water.rings), green: decodeRuns(file.green.rings),
    roads: decodeRuns(file.roads.points).map((points, i) => ({ width: metres(file.roads.width[i] ?? 0), points })),
    rails: decodeRuns(file.rails.points).map((points, i) => ({ kind: file.rails.kind[i] ?? 0, points })),
  };
}
