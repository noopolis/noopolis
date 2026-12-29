import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { loadCityRoofFaces } from "#city-maps";
import { inFootprint } from "../../../shared/layout/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { withRealRoofs } from "../layout/city-map-real-roofs.ts";
import { decodeSurveyIndex } from "../layout/city-map-survey.ts";
import { treesClearOfHouses } from "./city-survey-trees.ts";

it("plants no yard tree of Berlin in a house that only the surveyed roofs bring", async () => {
  const roofed = withRealRoofs(cityMap("berlin"), await loadCityRoofFaces("berlin"));
  const { yardTrees } = decodeSurveyIndex(JSON.parse(readFileSync(new URL("../../../../../../registry/cities/berlin/street.json", import.meta.url), "utf8")));
  const built = ({ at }: (typeof yardTrees)[number]): boolean =>
    roofed.buildingsNear(...at).some((b) => !!b.roofModel && !b.base && inFootprint(at, b.rings));
  const wrong = yardTrees.filter(built), free = treesClearOfHouses(roofed, yardTrees);
  expect(wrong.length).toBeGreaterThan(50);
  expect(free.filter(built)).toEqual([]);
  expect(free).toHaveLength(yardTrees.length - wrong.length);
});
