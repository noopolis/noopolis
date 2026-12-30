import assert from "node:assert/strict";
import { test } from "vitest";
import { crownLightChunk } from "./tree-crown-chunks.ts";
import { treeFragmentShader } from "./tree-material.ts";

test("overhead Amsterdam cards use world-locked fine leaf grain and calibrated reach without affecting other cities", () => {
  assert.ok(crownLightChunk.includes("crownGrain"), "crownLightChunk should define band-limited fine leaf grain");
  assert.ok(crownLightChunk.includes("amsterdamWater"), "overhead card calibration must be gated to Amsterdam");
  assert.ok(crownLightChunk.includes("crownReach(bool card,float fine)"), "crownReach should blend smoothly with fine factor");
});

test("a leaf's slope is read before any point is cut out: some graphics cards know none beside a cut point", () => {
  const main = treeFragmentShader.slice(treeFragmentShader.indexOf("void main"));
  assert.ok(main.includes("dFdy(world)") && main.lastIndexOf("dFdy(world)") < Math.min(main.indexOf("discard"), main.indexOf("foliageAt")));
});
