import { expect, test } from "vitest";
import { cityMapPatches, loadCityMapPatches } from "./city-map-patches-browser.ts";
import { cityMapPatches as nodePatches } from "./city-map-patches-node.ts";

test("map decoding loads only its city's corrections and retains them across city switches", async () => {
  await loadCityMapPatches("amsterdam");
  expect(cityMapPatches("amsterdam")).toBeUndefined();
  expect(() => cityMapPatches("rome")).toThrow("Load map patches");
  await loadCityMapPatches("pompeii");
  expect(cityMapPatches("pompeii")).toEqual(nodePatches("pompeii"));
  expect(() => cityMapPatches("rome")).toThrow("Load map patches");
  await loadCityMapPatches("rome");
  expect(cityMapPatches("rome")).toEqual(nodePatches("rome"));
  expect(cityMapPatches("pompeii")).toEqual(nodePatches("pompeii"));
});
