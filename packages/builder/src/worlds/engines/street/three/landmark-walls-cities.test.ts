import assert from "node:assert/strict";
import { test } from "vitest";
import { cutawayBuilder } from "../../../shared/three/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { isPaged, loadCityOverview, loadCityPage } from "../layout/city-paged.ts";
import { pageKey, pageOf } from "../layout/city-pages.ts";
import { cityById, cityIds } from "../layout/city-registry.ts";
import { mapVisits } from "../layout/city-map-visit.ts";
import { landmarkWallFaults, landmarkWallGaps } from "./landmark-wall-gaps-test-support.ts";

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
test("Rome Aurelian Wall North Bank opens cleanly at all eight angles and catches a dropped wall", () => {
  const visit = mapVisits(cityMap("rome"), new Set()).open("map/114");
  assert.ok(visit?.building.frame, "map/114 opens with a plan frame");
  const { layout, rings } = visit.building.frame;
  const zs = rings[0]!.map((p) => p[1]);
  assert.ok(layout.scale > 0 && (layout.body ?? 1) > 0, `positive scales: ${layout.scale}, ${layout.body}`);
  assert.ok(layout.hall[0] > Math.min(...zs) && layout.hall[1] < Math.max(...zs), "hall stays inside the curtain wall");
  const cut = cutawayBuilder({ owners: visit.shell.owners });
  for (let sector = 0; sector < 8; sector++) {
    const model = cut(visit.building, 0, 1, sector * Math.PI / 4);
    assert.ok(model && model.mesh.faces.length > 0, `sector ${sector} produces open geometry`);
    assert.ok(model.front.faces.length > 0, `sector ${sector} peels front faces`);
  }
  assert.deepEqual(landmarkWallGaps(visit), []);
  // Negative control: dropping the open floor's wall faces while keeping the uncut shell must report wall gaps.
  const owner = visit.shell.owners.get(visit.building.id)!;
  const dropped = landmarkWallGaps({
    building: visit.building,
    shell: { ...visit.shell, owners: new Map([[visit.building.id, { ...owner, faces: [] }]]) },
  });
  assert.ok(dropped.some((gap) => gap.wall), "negative control detects dropped outer walls");
});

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
