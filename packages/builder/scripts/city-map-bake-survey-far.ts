// The surveyed ground as it looks from farther away: the areas of 4 by 4 survey tiles joined by what they are paved with,
// the coats of cycle lanes and the widest paint, for the map views that show no single kerb (city-survey-far.ts).
import { FAR_TILES, packLine, SURVEY_USES, type CitySurveyTileFile, type SurveyUse } from "../src/worlds/engines/street/layout/city-map-survey.ts";
import type { Point2 } from "../src/worlds/shared/layout/index.ts";
import { ringsArea, type Rings } from "./city-map-bake-survey-geometry.ts";
import { CELL, fillCells, outlines } from "./city-map-bake-survey-gaps.ts";

/** How far an outline may lie off (m), the smallest piece (cells), and the least length of paint seen from there (m). */
const OFF = .5, LEAST = 60, LONG = 8;
// Uses that look the same from afar are one.
const SAME: Partial<Record<SurveyUse, SurveyUse>> = { parking: "road", cycle: "road", driveway: "walk", island: "walk" };

const unpack = (packed: readonly number[], corner: Point2, from = 0): Point2[] => {
  const points: Point2[] = [];
  let [x, z] = corner;
  for (let i = from; i + 1 < packed.length; i += 2) points.push([x += packed[i]! / 100, z += packed[i + 1]! / 100]);
  return points;
};
// Decimetres are fine enough, and shorter.
const coarse = (ring: readonly Point2[]): number[] => packLine(ring.map(([x, z]): Point2 => [Math.round(x * 10) * 10, Math.round(z * 10) * 10]));

/** Whether a piece of paint is long or wide enough to be seen from there. */
function seen(ring: readonly Point2[]): boolean {
  let long = 0;
  for (const a of ring) for (const b of ring) long = Math.max(long, Math.hypot(a[0] - b[0], a[1] - b[1]));
  return long > LONG || long > 1.5 && ringsArea([ring as Point2[]]) / long > .2;
}

/** The far tiles of a city, by column and row, from its tiles of `side` metres. */
export function farTiles(tiles: ReadonlyMap<string, CitySurveyTileFile>, side: number): Map<string, CitySurveyTileFile> {
  const groups = new Map<string, { corner: Point2; file: CitySurveyTileFile }[]>(), far = new Map<string, CitySurveyTileFile>();
  for (const [name, file] of tiles) {
    const [column = 0, row = 0] = name.split("_").map(Number), key = Math.floor(column / FAR_TILES) + "_" + Math.floor(row / FAR_TILES);
    groups.set(key, [...groups.get(key) ?? [], { corner: [column % FAR_TILES * side, row % FAR_TILES * side], file }]);
  }
  const across = Math.ceil(FAR_TILES * side / CELL);
  for (const [key, parts] of groups) {
    const cells = new Uint8Array(across * across), looks = new Map<number, readonly [number, number]>();
    for (const { corner, file } of parts) for (const [[material = 0, use = 0] = [], ...rings] of file.a ?? []) {
      const kind = SURVEY_USES[use]!, shown = SURVEY_USES.indexOf(SAME[kind] ?? kind), look = 1 + material * SURVEY_USES.length + shown;
      looks.set(look, [material, shown]);
      fillCells(rings.map((ring) => unpack(ring, corner)) as Rings, across, across, (cell) => { cells[cell] = look; });
    }
    const order = [...looks.keys()].sort((a, b) => +(SURVEY_USES[looks.get(a)![1]] === "road") - +(SURVEY_USES[looks.get(b)![1]] === "road") || a - b);
    const rank = new Uint8Array(256);
    order.forEach((look, i) => { rank[look] = i + 1; });
    const a = order.flatMap((look) => {
      const own = rank[look]!, at = (column: number, row: number): number => column < 0 || row < 0 || column >= across || row >= across ? 0 : rank[cells[row * across + column]!]!;
      // Each piece reaches a cell under those that come after it, so no gap opens between two outlines.
      const inside = (column: number, row: number): boolean => {
        const here = at(column, row);
        return here === own || here > own && (at(column - 1, row) === own || at(column + 1, row) === own || at(column, row - 1) === own || at(column, row + 1) === own);
      };
      return outlines(inside, across, across, OFF, LEAST).map((rings) => [[...looks.get(look)!, 0], ...rings.map(coarse)]);
    });
    const c = parts.flatMap(({ corner, file }) => (file.c ?? []).map((packed) => [packed[0]!, ...coarse(unpack(packed, corner, 1))]));
    const m = parts.flatMap(({ corner, file }) => (file.m ?? []).map((packed) => unpack(packed, corner)).filter(seen).map(coarse));
    if (a.length) far.set(key, { a, ...(c.length && { c }), ...(m.length && { m }) });
  }
  return far;
}
