import assert from "node:assert/strict";
import { test } from "vitest";
import { homely } from "./city-map-addresses.ts";
import type { MapBuilding } from "./city-map-buildings.ts";

function house(overrides: Partial<MapBuilding> = {}): MapBuilding {
  return {
    index: 0,
    rings: [[[0, 0], [6, 0], [6, 6], [0, 6]]],
    use: "house",
    roof: "gabled",
    top: 8,
    base: 0,
    year: 0,
    centre: [3, 3],
    box: [0, 6, 0, 6],
    ...overrides,
  };
}

test("homely rejects hidden, degenerate and zero-area footprints while accepting valid houses", () => {
  assert.equal(homely(house()), true);
  assert.equal(homely(house({ hidden: true })), false);
  assert.equal(homely(house({ rings: [[[3, 3]]] })), false);
  assert.equal(homely(house({ rings: [[[0, 0], [4, 0], [8, 0]]] })), false);
  assert.equal(homely(house({ rings: [] })), false);
});
