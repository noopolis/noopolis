import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";
import { pointInRing } from "../layout/city-map-plane.ts";
import { decodeSurveyIndex, decodeSurveyTile, type CitySurveyIndexFile, type CitySurveyTileFile, type SurveyArea } from "../layout/city-map-survey.ts";
import { groundDetailedFragmentShader } from "../../../shared/three/index.ts";
import { roadBond, SettRoad } from "./berlin-setts.ts";
import { surveyGround } from "./city-survey-paving.ts";

test("the actual survey draws diagonal cubes at the two passages and across Seydlitzstraße, rectangular courses on Metzer Straße", async () => {
  const root = new URL("../../../../../../registry/cities/berlin/", import.meta.url);
  const read = async (file: string): Promise<unknown> => JSON.parse(await readFile(new URL(file + ".json", root), "utf8"));
  const index = decodeSurveyIndex(await read("street") as CitySurveyIndexFile);
  for (const [x, z, bond] of [
    [-47.43, 109.96, SettRoad.arch], [-84.70, 76.45, SettRoad.diagonal], [-83.85, 81.1, SettRoad.diagonal],
    [-981.7, -425.04, SettRoad.cube], [546.4, -582.45, SettRoad.across],
  ] as const) {
    const col = Math.floor((x - index.origin[0]) / index.tileSize), row = Math.floor((z - index.origin[1]) / index.tileSize);
    const tile = decodeSurveyTile(await read(`street/${col}_${row}`) as CitySurveyTileFile, index, col, row);
    const area = tile.areas.findLast(({ rings }) => pointInRing([x, z], rings[0]!) && !rings.slice(1).some((ring) => pointInRing([x, z], ring)));
    expect(area?.material).toMatch(/-sett$/);
    expect(roadBond(area!), String([x, z])).toBe(bond);
  }
});

test("roads crossing a diagonal stretch keep their own bond and small cubes elsewhere use the diagonal", () => {
  const street: Omit<SurveyArea, "material"> = { use: "road", rings: [[[-47.43, 109.96]]], angle: .01 };
  expect(roadBond({ ...street, material: "large-sett" })).toBe(SettRoad.across);
  expect(roadBond({ ...street, material: "small-sett" })).toBe(SettRoad.diagonal);
});

test("the Berlin pass covers mapped squares, survey stones, the opera pavement and the bands between the domes", () => {
  const source = surveyGround(groundDetailedFragmentShader);
  expect(source).toContain("code==6.){code=27.");
  expect(source).toContain("code==29.&&operaMosaic(p)");
  expect(source).toContain("code==28.||code==37.");
  expect(source).toContain("vec2(.235,.29):cube?vec2(.205,.228)");
  expect(source.match(/=settCourses\(/g)).toHaveLength(3);
  expect(groundDetailedFragmentShader).not.toContain("settCourses");
});
