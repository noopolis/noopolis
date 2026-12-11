import assert from "node:assert/strict";
import { test } from "vitest";
import { cityMap } from "../layout/city-map-data.ts";
import { facadeWindow, windowSpots } from "./facade-window-spots.ts";

test("Almagro's street fronts give lit windows and balconies to stand at, nearest first", () => {
  const map = cityMap("buenos-aires-almagro"), spots = windowSpots(map, [0, 0], 40);
  console.log(spots.length, spots.filter((s) => s.balcony).length, new Set(spots.map((s) => s.id.split(".")[0])).size, spots.slice(0, 3));
  assert.ok(spots.length > 30);
  assert.ok(spots.some((s) => s.balcony) && spots.some((s) => !s.balcony));
  assert.ok(spots.every((s, i) => i === 0 || s.reach >= spots[i - 1]!.reach));
  assert.ok(spots.every((s) => s.storey >= 1 && s.at[1] > 1));
});

test("a window shows only under the roof, and the lit share follows the shader's rand", () => {
  assert.equal(facadeWindow(3, 1, 10, 0, 3, 1.1, 2), undefined);
  assert.equal(facadeWindow(1, 1, 10, 0, 1, 1.1, 9), undefined);
  let lit = 0;
  for (let col = 0; col < 400; col++) lit += facadeWindow(0, 3, 77, col, 2, 1.25, 9)?.lit ? 1 : 0;
  assert.ok(lit > 40 && lit < 360);
});
