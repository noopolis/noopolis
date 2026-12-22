import assert from "node:assert/strict";
import { test } from "vitest";
import { cityMesh } from "../../../shared/three/index.ts";
import { clearStationScreenCaches, createScreenCache } from "./station-screens-kit.ts";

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
