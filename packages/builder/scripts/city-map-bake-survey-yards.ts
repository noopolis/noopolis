// The ground between a city's streets and houses for its survey tiles: churchyards, parks, cemeteries and courtyards
// with the trees no register knows, as city-map-trace-yards.py read them from the photo and the height models.
import { YARD_TREE_STEPS, type SurveyMaterial, type SurveyUse } from "../src/worlds/engines/street/layout/city-map-survey.ts";
import type { Point2 } from "../src/worlds/shared/layout/index.ts";
import type { SurveyFeature } from "./city-map-bake-survey-objects.ts";

/** Paving darker than this in the photo (0 to 255) is asphalt. */
const DARK = 105;

/** What a traced piece of ground is paved or planted with. */
export function yardGround({ look, light }: SurveyFeature["properties"]): readonly [SurveyMaterial, SurveyUse] {
  if (look === "lawn") return ["green", "green"];
  if (look === "soil") return ["soil", "green"];
  if (look === "path") return ["gravel", "walk"];
  return [Number(light) < DARK ? "asphalt" : "pavers", "walk"];
}

export interface YardTree { readonly at: Point2; readonly height: number }

/** The trees of each tile as text: three bytes a tree, its place in steps of the tile's side and its height in quarter metres. */
export function packYardTrees(trees: readonly YardTree[], side: number): [column: number, row: number, trees: string][] {
  const tiles = new Map<string, number[]>();
  for (const { at: [x, z], height } of trees) {
    const column = Math.floor(x / side), row = Math.floor(z / side), key = column + "_" + row, step = (v: number, tile: number): number => Math.floor((v / side - tile) * YARD_TREE_STEPS);
    tiles.set(key, [...tiles.get(key) ?? [], step(x, column), step(z, row), Math.min(255, Math.round(height * 4))]);
  }
  return [...tiles].map(([key, bytes]) => [...key.split("_").map(Number), Buffer.from(bytes).toString("base64")] as [number, number, string])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}
