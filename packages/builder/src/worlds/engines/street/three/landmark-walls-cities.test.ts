import assert from "node:assert/strict";
import { test } from "vitest";
import { cityMap } from "../layout/city-map-data.ts";
import { isPaged, loadCityOverview, loadCityPage } from "../layout/city-paged.ts";
import { pageKey, pageOf } from "../layout/city-pages.ts";
import { cityById, cityIds } from "../layout/city-registry.ts";
import { landmarkWallFaults } from "./landmark-wall-gaps-test-support.ts";

// Every city with a baked map but Amsterdam, which landmark-walls.test.ts covers, and every city baked in pages.
const baked = cityIds().filter((id) => {
  try { return id !== "amsterdam" && !!cityMap(id); } catch { return false; }
});
const paged = cityIds().filter((id) => isPaged(cityById(id)));

test("every other city is tried, whole or page by page", () => {
  assert.ok(baked.length >= 10, `only ${baked.join(", ")}`);
  assert.ok(paged.includes("buenos-aires"), `only ${paged.join(", ")} in pages`);
});

// Every landmark keeps the walls along its outline standing when opened, from every side: a facade set back behind its
// steps, a wall that runs past a turret, a wing across a narrow slot and a wall thinner than a slot all stay.
test.each(baked)("no landmark in %s drops a wall when opened", (city) => {
  assert.deepEqual(landmarkWallFaults(cityMap(city)), []);
});

// A paged city's landmarks, on the pages that hold them.
test.each(paged)("no landmark in %s drops a wall when opened, page by page", async (id) => {
  const city = cityById(id), overview = await loadCityOverview(id);
  const pages = new Set(city.areas.filter((area) => area.role === "landmark").map((area) => pageKey(...pageOf(overview.grid, area.at))));
  assert.ok(pages.size, `${id} has landmarks`);
  for (const key of pages) {
    const page = await loadCityPage(id, key);
    assert.ok(page, `page ${key} of ${id} loads`);
    assert.deepEqual(landmarkWallFaults(page), [], `page ${key}`);
  }
});
