import { expect, it } from "vitest";
import { cityPaintingKit, loadCityPaintings } from "./ancient-painting-kit-browser.ts";

it("loads only the requested city's painting kit and shares an in-flight load", async () => {
  await loadCityPaintings("amsterdam");
  expect(cityPaintingKit("amsterdam")).toBeUndefined();
  expect(cityPaintingKit("rome")).toBeUndefined();
  expect(cityPaintingKit("pompeii")).toBeUndefined();

  const rome = loadCityPaintings("rome");
  expect(loadCityPaintings("rome")).toBe(rome);
  await rome;
  expect(cityPaintingKit("rome")?.data).toBeDefined();
  expect(cityPaintingKit("pompeii")).toBeUndefined();

  await loadCityPaintings("pompeii");
  expect(cityPaintingKit("pompeii")?.data).toBeDefined();
});
