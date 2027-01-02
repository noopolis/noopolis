import { expect, test } from "vitest";
import { orientedBox } from "../../../shared/layout/index.ts";
import type { MapBuilding } from "./city-map-buildings.ts";
import { decodeOpeningRoofs, openingRoofFootprints } from "./city-map-opening-roofs.ts";
import { readRoofModel } from "./city-map-roof-model.ts";

test("a streamed roof keeps its baked fit without changing the settled footprint", async () => {
  const house: MapBuilding = {
    index: 0, rings: [[[0, 0], [8, 0], [8, 4], [0, 4]]], use: "house", roof: "gabled",
    base: 0, top: 4, year: 0, centre: [4, 2], box: [0, 8, 0, 4],
  };
  const settledRing: MapBuilding["rings"] = [[[1, 1], [6, 1], [6, 4], [1, 4]]];
  const raw = orientedBox(house.rings[0]!);
  const footprint = openingRoofFootprints([house], { buildings: 1, ringData: 8, changes: [{ index: 0, rings: settledRing }] }, 8);
  expect(footprint).toBeDefined();
  const file = { attribution: "", buildings: [0], data: [10, 1, 1, 0, 30, 0, 0] };
  house.rings = settledRing;
  const signal = new AbortController().signal;

  expect(await decodeOpeningRoofs(file, [house], footprint!, signal)).toEqual([house]);
  expect(house.roofModel?.pieces).toEqual(readRoofModel(file.data, 0, raw)[0].pieces);
  expect(house.rings).toBe(settledRing);
  expect(await decodeOpeningRoofs(file, [house], footprint!, signal)).toEqual([]);
});
