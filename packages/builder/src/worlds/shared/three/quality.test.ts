import assert from "node:assert/strict";
import { test } from "vitest";
import { qualityProfiles } from "../../contract/quality.ts";
import { detectTier } from "./quality.ts";

const gpu = { maxTexture: 16384, software: false };

test("the detected tier follows the machine: cores, memory, the GPU and the viewer's preferences", () => {
  assert.equal(detectTier({ hardwareConcurrency: 10, deviceMemory: 16 }, gpu, false), "high");
  assert.equal(detectTier({ hardwareConcurrency: 4, deviceMemory: 8 }, gpu, false), "medium");
  assert.equal(detectTier({ hardwareConcurrency: 2, deviceMemory: 8 }, gpu, false), "low");
  assert.equal(detectTier({ hardwareConcurrency: 10, deviceMemory: 16 }, { maxTexture: 16384, software: true }, false), "low");
  assert.equal(detectTier({ hardwareConcurrency: 10, deviceMemory: 16 }, null, false), "low");
  assert.equal(detectTier({ hardwareConcurrency: 10, deviceMemory: 16 }, { maxTexture: 2048, software: false }, false), "low");
  // Data saver and reduced motion keep a strong machine at medium.
  assert.equal(detectTier({ hardwareConcurrency: 10, deviceMemory: 16, connection: { saveData: true } }, gpu, false), "medium");
  assert.equal(detectTier({ hardwareConcurrency: 10, deviceMemory: 16 }, gpu, true), "medium");
});

test("tiers only lower looks, from high (today's drawing) down to low", () => {
  const { high, medium, low } = qualityProfiles;
  assert.deepEqual([high.maxPixelRatio, high.antialias, high.weather, high.detailedRobots], [2, true, true, Infinity]);
  assert.ok(low.maxPixelRatio <= medium.maxPixelRatio && medium.maxPixelRatio <= high.maxPixelRatio);
  assert.ok(low.detailedRobots <= medium.detailedRobots && medium.detailedRobots <= high.detailedRobots);
  assert.equal(low.weather, false);
});
