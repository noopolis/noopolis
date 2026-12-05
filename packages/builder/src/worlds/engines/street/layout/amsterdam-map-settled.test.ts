// The settlement kept beside the map is what settling the map works out today, so a page that applies it decodes the
// same buildings as one that settles them. After a bake or a change to how the map settles:
//   node --conditions=noopolis-source packages/builder/scripts/amsterdam-map-settle.ts
import assert from "node:assert/strict";
import { test } from "vitest";
import { amsterdamMapFile } from "#amsterdam-map";
import { decodeAmsterdamMap } from "./amsterdam-map-data.ts";
import { amsterdamMapSettlement } from "./amsterdam-map-settled-bake.ts";
import { applySettled, keptSettlement } from "./amsterdam-map-settled.ts";

test("the kept settlement is the one the map works out, and decoding with it settles the buildings the same", { timeout: 60000 }, () => {
  assert.deepEqual(keptSettlement, JSON.parse(JSON.stringify(amsterdamMapSettlement())),
    "run scripts/amsterdam-map-settle.ts to keep the settlement in step with the map");
  const file = amsterdamMapFile()!;
  assert.equal(JSON.stringify(decodeAmsterdamMap(file, "kept").buildings), JSON.stringify(decodeAmsterdamMap(file, "here").buildings));
});

test("a settlement worked out from another map changes nothing", () => {
  const buildings = decodeAmsterdamMap(amsterdamMapFile()!, "none").buildings, before = JSON.stringify(buildings);
  assert.equal(applySettled(buildings, { ...keptSettlement, ringData: keptSettlement.ringData + 1 }, keptSettlement.ringData), false);
  assert.equal(JSON.stringify(buildings), before);
});
