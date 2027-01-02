import assert from "node:assert/strict";
import { test } from "vitest";
import { describeScope, placeOnFloor } from "./street-scope-view.ts";

test("the whole map counts every agent, also one not yet in a building", () => {
  const scope = describeScope({ projectName: "Amsterdam", districtBuildings: [], classic: false, everyone: 1 });
  assert.equal(scope.subtitle, "1 agent · 0 places");
});

test("the open floor of a house of flats is the home that lives there", () => {
  const house = { use: "apartments", unitSites: [{ id: "first", floor: 3 }, { id: "second", floor: 2 }] };
  assert.equal(placeOnFloor("first", house, 2), "second");
  assert.equal(placeOnFloor("first", house, 3), "first");
  assert.equal(placeOnFloor("first", house, 0), "first/floor-1");
  assert.equal(placeOnFloor("shop", { use: "shop", unitSites: [{ id: "shop", floor: 0 }] }, 1), "shop");
  assert.equal(placeOnFloor("park", undefined, 0), "park");
});
