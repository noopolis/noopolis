import assert from "node:assert/strict";
import { test } from "vitest";
import { cityMesh } from "../../../shared/three/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { cityStationScreenInstances } from "./station-screens-cities.ts";
import { clearStationScreenCaches, createScreenCache } from "./station-screens-kit.ts";
import { overviewBoards } from "../view/station-hall-light.ts";

test("createScreenCache bounds LRU entries across ticks and clears on city switch", () => {
  const cache = createScreenCache(160);
  // Simulate 10 platform boards ticking across 120 seconds (1,200 distinct readout keys).
  for (let sec = 0; sec < 120; sec++) {
    for (let board = 0; board < 10; board++) {
      const key = `ams-cta::${board}::g:3.15:1.14::${sec}::IC|Utrecht|on_time|0|${Math.max(0, 120 - sec)}`;
      cache.getOrBuild(key, () => cityMesh());
    }
  }
  assert.ok(cache.size() <= 32, `cache must stay strictly bounded (got ${cache.size()})`);

  // Repeated readout on the same second hits cache without rebuilding.
  const buildsBefore = cache.builds();
  cache.getOrBuild("ams-cta::0::g:3.15:1.14::119::IC|Utrecht|on_time|0|1", () => cityMesh());
  assert.equal(cache.builds(), buildsBefore, "identical readout key must hit cache");

  // City switch releases every cached station screen mesh.
  clearStationScreenCaches();
  assert.equal(cache.size(), 0, "clearStationScreenCaches must empty registered screen caches");
});

test("a second frame at the same second reuses every board of the city", () => {
  for (const cityId of ["amsterdam", "paris", "tokyo", "new-york", "buenos-aires-almagro", "florence"]) {
    const context = {
      cityId, map: cityMap(cityId), services: undefined, vehicles: [], scenery: [],
      renderTick: 100, tickSeconds: 15, simSecondsOfDay: 12 * 3600,
    };
    const first = cityStationScreenInstances(context), second = cityStationScreenInstances(context);
    const rebuilt = second.filter((instance, i) => instance.mesh !== first[i]!.mesh);
    assert.equal(rebuilt.length, 0, `${cityId} rebuilt ${rebuilt.length} of ${second.length} boards`);
  }
  clearStationScreenCaches();
});

test("overviewBoards skips building and clears cached station screen meshes at automatic overview", () => {
  const cache = createScreenCache(16);
  cache.getOrBuild("berlin-clk::1", () => cityMesh());
  assert.equal(cache.size(), 1);
  let built = 0;
  assert.deepEqual(overviewBoards(true, () => { built++; return []; }), []);
  assert.equal(built, 0, "automatic overview must not build station board meshes");
  assert.equal(cache.size(), 0, "automatic overview must clear cached station board meshes");
  overviewBoards(false, () => { built++; return []; });
  assert.equal(built, 1, "near views still build station board meshes");
});
