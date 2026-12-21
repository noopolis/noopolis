// The settlement kept beside each city's map is what settling the map works out today, so a page that applies it
// decodes the same buildings as one that settles them. After a bake or a change to how maps settle:
//   node --conditions=noopolis-source packages/builder/scripts/city-map-settle.ts <id>
import assert from "node:assert/strict";
import { test } from "vitest";
import { cityMapFiles, loadCityPageFiles } from "#city-maps";
import { decodeCityMap } from "./city-map-data.ts";
import { cityMapSettlement, pageChanges, settlementMapFile } from "./city-map-settled-bake.ts";
import { applySettled, type CityMapFiles } from "./city-map-settled.ts";
import { mergeCityMapFiles } from "./city-map-merge.ts";
import { isPaged, loadCityOverview } from "./city-paged.ts";
import { pageAt, pageBox, pageKey, pageOf, pagesInBox } from "./city-pages.ts";
import { cityById, cityIds, type City } from "./city-registry.ts";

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

for (const id of cityIds()) {
  test(id + ": the kept settlement reproduces the fresh settlement", { timeout: 60000 }, async () => {
    const city = cityById(id);
    if (isPaged(city)) {
      await checkArrival(city);
      // Adjacent pages settle together in row-major order; a 2x2 block with a one-page border settles every
      // page against all eight neighbours while keeping memory bounded.
      const overview = await loadCityOverview(id);
      const keys = [...overview.pages.keys()].sort((a, b) => {
        const [ax, ay] = pageAt(a), [bx, by] = pageAt(b);
        return ay - by || ax - bx;
      });
      assert.ok(keys.length > 0);
      const coords = new Map(keys.map((key) => [key, pageAt(key)]));
      const cols = [...new Set([...coords.values()].map(([x]) => x))].sort((a, b) => a - b);
      const rows = [...new Set([...coords.values()].map(([, y]) => y))].sort((a, b) => a - b);
      let checked = 0;
      for (let yi = 0; yi < rows.length; yi += 2) {
        const y0 = rows[yi]!, y1 = rows[Math.min(rows.length - 1, yi + 1)]!;
        for (let xi = 0; xi < cols.length; xi += 2) {
          const x0 = cols[xi]!, x1 = cols[Math.min(cols.length - 1, xi + 1)]!;
          const windowKeys = keys.filter((key) => {
            const [x, y] = coords.get(key)!;
            return x >= x0 - 1 && x <= x1 + 1 && y >= y0 - 1 && y <= y1 + 1;
          });
          const ownKeys = new Set(windowKeys.filter((key) => {
            const [x, y] = coords.get(key)!;
            return x >= x0 && x <= x1 && y >= y0 && y <= y1;
          }));
          if (!ownKeys.size) continue;
          const windowPages: CityMapFiles[] = [];
          for (const key of windowKeys) {
            const page = await loadCityPageFiles(id, key);
            windowPages.push({ map: settlementMapFile(page.map), settled: page.settled });
          }
          const { changes } = cityMapSettlement(id, mergeCityMapFiles(windowPages, [], [0, 0, 0, 0]));
          let from = 0;
          for (const [i, page] of windowPages.entries()) {
            const key = windowKeys[i]!, buildings = page.map.buildings.use.length;
            if (ownKeys.has(key)) {
              const fresh = { buildings, ringData: page.map.buildings.rings.length, changes: pageChanges(changes, from, from + buildings) };
              assert.deepEqual(page.settled, JSON.parse(JSON.stringify(fresh)), id + "/" + key);
              assert.deepEqual(decodeCityMap(id, page, "kept").buildings, decodeCityMap(id, { map: page.map, settled: fresh }, "kept").buildings);
              checked++;
            }
            from += buildings;
          }
        }
      }
      assert.equal(checked, keys.length);
    } else {
      const files = cityMapFiles(id)!;
      assert.deepEqual(files.settled, JSON.parse(JSON.stringify(cityMapSettlement(id))),
        "run scripts/city-map-settle.ts " + id + " to keep the settlement in step with the map");
      assert.equal(JSON.stringify(decodeCityMap(id, files, "kept").buildings), JSON.stringify(decodeCityMap(id, files, "here").buildings));
    }
  });
}

test("a settlement worked out from another map changes nothing", () => {
  const files = cityMapFiles("amsterdam")!, kept = files.settled;
  const buildings = decodeCityMap("amsterdam", files, "none").buildings, before = JSON.stringify(buildings);
  assert.equal(applySettled(buildings, { ...kept, ringData: kept.ringData + 1 }, kept.ringData), false);
  assert.equal(JSON.stringify(buildings), before);
});

test("settlementMapFile strips non-building layers while keeping platform cover and hidden bridge buildings", () => {
  const amsterdam = settlementMapFile(cityMapFiles("amsterdam")!.map);
  assert.equal(amsterdam.ways.points.length, 0);
  assert.equal(amsterdam.water.rings.length, 0);
  assert.equal(amsterdam.trees.length, 0);
  assert.ok((amsterdam.bridges?.hidden.length ?? 0) > 0);
  const tokyo = settlementMapFile(cityMapFiles("tokyo")!.map);
  assert.ok(tokyo.cover.kind.length > 0 && tokyo.cover.kind.length < cityMapFiles("tokyo")!.map.cover.kind.length);
});
