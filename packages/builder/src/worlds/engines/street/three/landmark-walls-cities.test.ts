import assert from "node:assert/strict";
import { test } from "vitest";
import { cityMap } from "../layout/city-map-data.ts";
import { cityIds } from "../layout/city-registry.ts";
import { landmarkWallFaults } from "./landmark-wall-gaps-test-support.ts";

// Every city with a baked map but Amsterdam, which landmark-walls.test.ts covers.
const baked = cityIds().filter((id) => {
  try { return id !== "amsterdam" && !!cityMap(id); } catch { return false; }
});

test("every other city with a baked map is tried", () => {
  assert.ok(baked.length >= 10, `only ${baked.join(", ")}`);
});

// Every landmark keeps the walls along its outline standing when opened, from every side: a facade set back behind its
// steps, a wall that runs past a turret, a wing across a narrow slot and a wall thinner than a slot all stay.
test.each(baked)("no landmark in %s drops a wall when opened", (city) => {
  assert.deepEqual(landmarkWallFaults(city), []);
});
