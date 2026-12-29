import assert from "node:assert/strict";
import { test } from "vitest";
import { ancientPaint } from "../../../shared/layout/index.ts";
import { romePaints } from "./rome-esquiline-b-kit.ts";
import { ROME_STONES } from "./skin-rome-landmarks.ts";
import { romeCampusPalette } from "./skin-rome-materials.ts";

test("a column of coloured marble in Rome is turned from one stone, not laid of many slabs", () => {
  const p = romePaints();
  assert.deepEqual(p.giallo, ancientPaint("whiteMarble", ROME_STONES.gialloAntico));
  assert.deepEqual(p.porphyry, ancientPaint("whiteMarble", ROME_STONES.porphyry));
  for (const stone of [ROME_STONES.gialloAntico, ROME_STONES.porphyry, ROME_STONES.pavonazzetto]) assert.equal(romeCampusPalette[stone], "whiteMarble");
});
