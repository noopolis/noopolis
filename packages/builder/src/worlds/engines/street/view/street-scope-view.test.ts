import assert from "node:assert/strict";
import { test } from "vitest";
import { describeScope } from "./street-scope-view.ts";

test("the whole map counts every agent, also one not yet in a building", () => {
  const scope = describeScope({ projectName: "Amsterdam", districtBuildings: [], classic: false, everyone: 1 });
  assert.equal(scope.subtitle, "1 agent · 0 buildings");
});
