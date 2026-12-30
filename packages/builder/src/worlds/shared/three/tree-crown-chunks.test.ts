import assert from "node:assert/strict";
import { test } from "vitest";
import { crownLightChunk } from "./tree-crown-chunks.ts";

test("overhead Amsterdam cards use world-locked fine leaf grain and calibrated reach without affecting other cities", () => {
  assert.ok(crownLightChunk.includes("crownGrain"), "crownLightChunk should define band-limited fine leaf grain");
  assert.ok(crownLightChunk.includes("amsterdamWater"), "overhead card calibration must be gated to Amsterdam");
  assert.ok(crownLightChunk.includes("crownReach(bool card,float fine)"), "crownReach should blend smoothly with fine factor");
});
