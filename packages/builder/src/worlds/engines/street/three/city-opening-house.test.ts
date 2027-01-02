import { expect, it } from "vitest";
import type { AxisView } from "../../../shared/layout/index.ts";
import type { MapBuilding } from "../layout/city-map-data.ts";
import { openingHouse } from "./city-opening-house.ts";

const view: AxisView = { right: [1,0,0], down: [0,0,1], front: [0,1,0], scale: 1, ox: 0, oy: 0, w: 40, h: 20 };
const house = { box: [45, 50, 5, 10], base: 0, top: 8 } as MapBuilding;

it("defers a house outside the picture unless it shades the visible street", () => {
  expect(openingHouse(view, undefined, house)).toBe(false);
  expect(openingHouse(view, [1,1,0], house)).toBe(true);
  expect(openingHouse(view, [-1,1,0], house)).toBe(false);
  expect(openingHouse({ ...view, ox: -20 }, undefined, house)).toBe(true);
});

it("defers a building whose entire projection is smaller than one pixel", () => {
  const tiny = { ...house, box: [1,1.1,1,1.1], top: .1 } as MapBuilding;
  expect(openingHouse(view, undefined, tiny)).toBe(false);
  expect(openingHouse({ ...view, scale: 10 }, undefined, tiny)).toBe(true);
});
