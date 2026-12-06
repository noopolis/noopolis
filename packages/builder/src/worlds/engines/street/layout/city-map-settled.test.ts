// The settlement kept beside each city's map is what settling the map works out today, so a page that applies it
// decodes the same buildings as one that settles them. After a bake or a change to how maps settle:
//   node --conditions=noopolis-source packages/builder/scripts/city-map-settle.ts <id>
import assert from "node:assert/strict";
import { test } from "vitest";
import { cityMapFiles } from "#city-maps";
import { decodeCityMap } from "./city-map-data.ts";
import { cityMapSettlement } from "./city-map-settled-bake.ts";
import { applySettled } from "./city-map-settled.ts";
import { cityIds } from "./city-registry.ts";

test("each city's kept settlement is the one its map works out, and decoding with it settles the buildings the same", { timeout: 60000 }, () => {
  for (const id of cityIds()) {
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
