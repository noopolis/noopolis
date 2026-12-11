import { expect, test } from "vitest";
import type { MapBuilding } from "./city-map-data.ts";
import { eaveOf } from "./city-map-places.ts";
import { cityById } from "./city-registry.ts";
import { cityRoofStyle } from "./city-roof-style.ts";

// A small house, its roof unmapped: what OpenStreetMap and the cadastral imports give most of Almagro.
const house = (overrides: Partial<MapBuilding> = {}): MapBuilding => ({
  index: 1, rings: [[[0, 0], [3.5, 0], [3.5, 10], [0, 10]]], use: "house", roof: "unknown", top: 4, base: 0, year: 0,
  centre: [1.75, 5], box: [0, 3.5, 0, 10], ...overrides,
});

test("a city's roof rules give its unmapped roofs their style, mapped shapes first", () => {
  const almagro = cityById("buenos-aires-almagro"), berlin = cityById("berlin");
  expect(cityRoofStyle(almagro, house(), house())).toBe("flat");
  expect(cityRoofStyle(almagro, house({ roof: "gabled" }), house())).toBe("gabled");
  expect(cityRoofStyle(berlin, house({ year: 1895 }), house({ year: 1895 }))).toBe("berliner-dach");
});

test("a house drawn close up keeps the flat roof its city's rules give it, and Amsterdam's keeps its gable", () => {
  expect(eaveOf(house(), "buenos-aires-almagro")).toBe(4);
  expect(eaveOf(house(), "amsterdam")).toBeLessThan(4);
});
