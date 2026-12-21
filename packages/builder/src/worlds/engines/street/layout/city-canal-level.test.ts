import assert from "node:assert/strict";
import { test } from "vitest";
import { cabinFloor, canalDrop, houseboatPrism, waterLevel } from "./city-canal-level.ts";
import { GROUND_Y, WATER_Y } from "./city-map-levels.ts";

test("Amsterdam's canals lie two metres under the quays, and a city without canals keeps its water flush", () => {
  assert.ok(Math.abs(canalDrop("amsterdam") * 2.4 - 2) < 1e-9);
  assert.ok(Math.abs(GROUND_Y - waterLevel("amsterdam") - 2 / 2.4) < 1e-9, "the water lies below the quay's top");
  assert.equal(waterLevel("florence"), WATER_Y);
  assert.equal(waterLevel(undefined), WATER_Y);
});

test("a houseboat floats on its city's water, its cabin on the hull's deck", () => {
  const boat = { base: 0, top: 1 };
  assert.deepEqual(houseboatPrism(boat, "amsterdam"), [waterLevel("amsterdam"), waterLevel("amsterdam") + 1]);
  assert.ok(cabinFloor("amsterdam") > waterLevel("amsterdam") && cabinFloor("amsterdam") < GROUND_Y);
  assert.equal(cabinFloor("florence"), WATER_Y);
});
