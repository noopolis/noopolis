// The settlement kept beside each city's map is what settling the map works out today, so a page that applies it
// decodes the same buildings as one that settles them. After a bake or a change to how maps settle:
//   node --conditions=noopolis-source packages/builder/scripts/city-map-settle.ts <id>
import assert from "node:assert/strict";
import { test } from "vitest";
import { cityMapFiles, loadCityPageFiles } from "#city-maps";
import { decodeCityMap } from "./city-map-data.ts";
import { cityMapSettlement } from "./city-map-settled-bake.ts";
import { applySettled } from "./city-map-settled.ts";
import { cityById, cityIds, type City } from "./city-registry.ts";
import { mergeCityMapFiles } from "./city-map-merge.ts";
import { isPaged, loadCityOverview } from "./city-paged.ts";
import { pageBox, pageKey, pageOf, pagesInBox } from "./city-pages.ts";
import { drawnBuilding, sharedGround, SLIVER } from "./city-map-settle.ts";

async function checkArrival(city: City) {
  const { grid, pages } = await loadCityOverview(city.id);
  const [column, row] = pageOf(grid, city.arrival), centre = pageKey(column, row);
  const [left, right, near, far] = pageBox(grid, column, row), margin = grid.size / 2;
  const keys = pagesInBox(grid, new Set(pages.keys()), [left - margin, right + margin, near - margin, far + margin]);
  const files = await Promise.all(keys.map(key => loadCityPageFiles(city.id, key)));
  const joined = mergeCityMapFiles(files, [], [left - grid.size, right + grid.size, near - grid.size, far + grid.size]);
  const kept = decodeCityMap(city.id, joined, "kept"), fresh = decodeCityMap(city.id, joined, "here");
  const index = keys.indexOf(centre);
  assert.ok(index >= 0);
  const start = files.slice(0, index).reduce((total, file) => total + file.map.buildings.use.length, 0);
  const end = start + files[index]!.map.buildings.use.length;
  assert.deepEqual(kept.buildings.slice(start, end), fresh.buildings.slice(start, end));
  for (const building of kept.buildings.slice(start, end).filter(drawnBuilding)) {
    const [west, east, north, south] = building.box;
    for (const other of kept.buildingsNear((west + east) / 2, (north + south) / 2, Math.max(east - west, south - north) / 2))
      if (drawnBuilding(other)) assert.ok(sharedGround(building, other) <= SLIVER, city.id + " " + building.index + " overlaps " + other.index);
  }
}

test("each city's kept settlement is the one its map works out, and decoding with it settles the buildings the same", { timeout: 60000 }, async () => {
  for (const id of cityIds()) {
    const city = cityById(id);
    if (isPaged(city)) {
      await checkArrival(city);
      continue;
    }
    const files = cityMapFiles(id)!;
    assert.deepEqual(files.settled, JSON.parse(JSON.stringify(cityMapSettlement(id))),
      "run scripts/city-map-settle.ts " + id + " to keep the settlement in step with the map");
    assert.equal(JSON.stringify(decodeCityMap(id, files, "kept").buildings), JSON.stringify(decodeCityMap(id, files, "here").buildings));
  }
});

test("a settlement worked out from another map changes nothing", () => {
  const files = cityMapFiles("amsterdam")!, kept = files.settled;
  const buildings = decodeCityMap("amsterdam", files, "none").buildings, before = JSON.stringify(buildings);
  assert.equal(applySettled(buildings, { ...kept, ringData: kept.ringData + 1 }, kept.ringData), false);
  assert.equal(JSON.stringify(buildings), before);
});
