import { expect, test } from "vitest";
import type { CityPaletteConfig } from "@noopolis/model";
import type { MapBuilding } from "./city-map-data.ts";
import { paletteWallHex } from "./city-place-looks.ts";

const walls = (brickShare?: number): CityPaletteConfig["walls"] => ({
  brick: ["#aa0000"], plaster: ["#eeeeee"], stone: ["#cccccc"], marble: ["#dddddd"], ruin: ["#777777"], trim: "#ffffff",
  ...(brickShare !== undefined && { brickShare }),
});
const house = { index: 1, rings: [[[0, 0], [4, 0], [4, 10], [0, 10]]], use: "house", roof: "flat", top: 9, base: 0, year: 0,
  centre: [2, 5], box: [0, 4, 0, 10] } satisfies MapBuilding;
const brickOf = (w: CityPaletteConfig["walls"]): number =>
  Array.from({ length: 1000 }, (_, seed) => paletteWallHex(w, house, seed * 2654435761 >>> 0)).filter((hex) => hex === "#aa0000").length / 1000;

test("a palette's brick share sets how many houses stand in bare brick, unset keeps three in five", () => {
  expect(brickOf(walls(0.18))).toBeCloseTo(0.18, 1);
  expect(brickOf(walls(0))).toBe(0);
  expect(brickOf(walls())).toBeCloseTo(0.6, 1);
});
