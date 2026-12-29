import { readFile } from "node:fs/promises";
import { cityProjection, parseCityDefinition } from "@noopolis/model";
import { expect, test } from "vitest";
import { pointInRing } from "../src/worlds/engines/street/layout/city-map-plane.ts";
import { decodeSurveyIndex, decodeSurveyTile, type CitySurveyIndexFile, type CitySurveyTileFile } from "../src/worlds/engines/street/layout/city-map-survey.ts";
import type { Point2 } from "../src/worlds/shared/layout/index.ts";
import { fillGaps } from "./city-map-bake-survey-gaps.ts";
import { boxOf, pointInArea, type Rings } from "./city-map-bake-survey-geometry.ts";
import { openMaterial, pavedLanes, repaved, surfaceFeatures, SURFACE_QUERY, type PavedLine } from "./city-map-bake-survey-surfaces.ts";

const box = (l: number, r: number, n: number, f: number): Point2[] => [[l, n], [r, n], [r, f], [l, f]];
const way = (id: number, tags: Record<string, string>, line: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 0]]) => ({ id, tags, geometry: line.map(([lon, lat]) => ({ lat, lon })) });

test("the open map's words for paving become ours, and a street checked on a photo keeps its asphalt", () => {
  expect(openMaterial(way(1, { surface: "sett" }), false)).toBe("large-sett");
  expect(openMaterial(way(1, { surface: "sett" }), true)).toBe("small-sett");
  expect(openMaterial(way(1, { surface: "sett", "sett:length": "0.1" }), false)).toBe("small-sett");
  expect(openMaterial(way(1, { surface: "paving_stones" }), false)).toBe("pavers");
  expect(openMaterial(way(1, { surface: "asphalt" }), false)).toBeUndefined();
  expect(openMaterial(way(23129533, { highway: "service", surface: "sett" }), false)).toBeUndefined();
  expect(openMaterial(way(977762573, { surface: "sett" }), false)).toBeUndefined();
});

test("a square is an outline and a street a line", () => {
  const [square, street, ...rest] = surfaceFeatures([way(1, { place: "square", surface: "sett" }), way(2, { highway: "residential", surface: "sett" }), way(3, { place: "square", surface: "asphalt" })]);
  expect(square).toMatchObject({ properties: { material: "small-sett" }, geometry: { type: "Polygon" } });
  expect(street).toMatchObject({ properties: { material: "large-sett" }, geometry: { type: "LineString" } });
  expect(rest).toHaveLength(0);
});

test("service paving stays separate from a neighbouring main road", () => {
  expect(SURFACE_QUERY).toContain('["highway"="service"]');
  const [yard, street] = surfaceFeatures([way(1, { highway: "service", surface: "sett" }), way(2, { highway: "residential", surface: "sett" })]);
  expect(yard?.properties).toMatchObject({ material: "large-sett", service: true });
  expect(street?.properties.service).toBeUndefined();
});

test("a hole in a street with setts is paved with setts from kerb to kerb, and an asphalt street crosses it", () => {
  const lanes = [{ line: [[0, 20], [100, 20]] as Point2[], half: 3, walk: 2 }, { line: [[70, 0], [70, 40]] as Point2[], half: 4, walk: 0 }];
  const streets: PavedLine[] = [{ line: [[0, 20.5], [100, 20.5]], material: "large-sett" }, { line: [[70, 0], [70, 40]], material: "asphalt" }];
  const world = { width: 100, depth: 40, driven: [[box(0, 20, 17, 23)]], raised: [], houses: [], water: [], trees: [], kerbs: [], lanes };
  expect(fillGaps(world).paved).toHaveLength(0);
  const { road, paved } = fillGaps({ ...world, paved: pavedLanes(lanes, streets) });
  const lies = (all: readonly Rings[], p: Point2): boolean => all.some((rings) => pointInArea(p, rings)), stone = paved.map(({ rings }) => rings);
  expect(new Set(paved.map(({ material }) => material))).toEqual(new Set(["large-sett"]));
  for (const p of [[40, 20], [40, 17.6], [40, 22.4], [90, 20]] as Point2[]) expect(lies(stone, p)).toBe(true);
  for (const p of [[70, 20], [70, 8], [40, 26], [8, 20]] as Point2[]) expect(lies(stone, p)).toBe(false);
  expect(lies(road, [70, 20])).toBe(true);
});

test("an area the survey saw as asphalt has setts where most of its streets have them today", () => {
  const today = repaved([{ line: [[0, 5], [60, 5]], material: "large-sett" }, { line: [[60, 5], [100, 5]], material: "asphalt" }]);
  const ask = (ring: Point2[]) => today((p) => pointInRing(p, ring), boxOf(ring));
  expect(ask(box(0, 60, 0, 10))).toBe("large-sett");
  expect(ask(box(0, 100, 0, 10))).toBeUndefined();
  expect(ask(box(60, 100, 0, 10))).toBeUndefined();
  expect(ask(box(0, 60, 10, 20))).toBeUndefined();
});

test("the passage of the Oberwallstraße and the new part of the Bebelplatz have setts, with rows of slabs in the square", async () => {
  const home = new URL("../../registry/cities/berlin/", import.meta.url), read = async (name: string) => JSON.parse(await readFile(new URL(name, home), "utf8")) as unknown;
  const { map } = parseCityDefinition(await read("city.json"), "berlin"), plane = cityProjection(map.origin), index = decodeSurveyIndex(await read("street.json") as CitySurveyIndexFile);
  const surface = async (at: Point2) => {
    const column = Math.floor((at[0] - index.origin[0]) / index.tileSize), row = Math.floor((at[1] - index.origin[1]) / index.tileSize);
    const { areas } = decodeSurveyTile(await read(`street/${column}_${row}.json`) as CitySurveyTileFile, index, column, row);
    return areas.findLast(({ rings }) => pointInArea(at, rings));
  };
  const ground = async (lat: number, lon: number) => (await surface(plane.project(lat, lon)))?.material;
  // A service street off Seydlitzstraße and the asphalt approach to the Oberwallstraße passage.
  expect(await ground(52.52824815, 13.36309155)).toBe("large-sett");
  expect(await ground(52.51587, 13.39660)).toBe("asphalt");
  expect(await ground(52.51638, 13.3965)).toBe("large-sett");
  expect(await ground(52.5166213, 13.3941569)).toBe("small-sett");
  expect(await ground(52.5166473, 13.3941592)).toBe("stone-slabs");
  expect((await surface([-452.9, -246.3]))?.material).toBe("asphalt");
  // A cut along either axis must preserve the direction of the whole service lane.
  for (const [x, z, dx, dz] of [[-1144, -79.446, 0.015, 0], [-1099.565, -496, 0, 0.015], [-1096, -492.102, 0.015, 0]] as const) {
    const left = await surface([x - dx, z - dz]), right = await surface([x + dx, z + dz]);
    expect(left?.material).toMatch(/-sett$/);
    expect(right?.material).toBe(left?.material);
    expect(right?.angle).toBe(left?.angle);
  }
});
