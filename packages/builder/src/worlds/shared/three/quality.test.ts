import assert from "node:assert/strict";
import { test, vi } from "vitest";
import { qualityProfiles } from "../../core/index.ts";
import { detectTier, noteFrame, resolutionGovernor, resolutionScale } from "./quality.ts";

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

test("dynamic resolution changes at most once per hold under fluctuating frame times and never flips straight back", () => {
  const governor = resolutionGovernor(() => 0.5, 4000);
  const changes: { at: number; scale: number }[] = [];
  let now = 0, scale = governor.scale;
  // A minute of frames whose spacing swings between smooth and slow every second or two.
  for (let frame = 0; now < 60_000; frame++) {
    now += Math.floor(frame / 100) % 2 ? 31 : 12;
    const next = governor.note(now);
    if (next !== scale) changes.push({ at: now, scale: (scale = next) });
  }
  for (const [i, change] of changes.entries()) {
    const before = changes[i - 1];
    if (!before) continue;
    assert.ok(change.at - before.at >= 4000, "two changes " + (change.at - before.at) + " ms apart");
    if (change.scale > before.scale) assert.ok(change.at - before.at >= 8000, "a step back up waits twice the hold");
  }
  assert.ok(changes.length >= 2, "the probe swung the resolution " + changes.length + " times");
  // Steady slow frames step down one size at a time, and steady fast ones bring it back up.
  const steady = resolutionGovernor(() => 0.5, 4000);
  let t = 0;
  for (; t < 5000; t += 30) steady.note(t);
  assert.equal(steady.scale, 0.85);
  for (; t < 30_000; t += 10) steady.note(t);
  assert.equal(steady.scale, 1);
});

test("an on-demand scene keeps full resolution when its draws reach the next display frame", () => {
  let next: FrameRequestCallback | undefined, requested = 0;
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { next = callback; return ++requested; });
  try {
    let stamp = 0;
    for (let frame = 0; frame < 135; frame++) {
      stamp += 1000 / 30;
      noteFrame(stamp);
      noteFrame(stamp);
      next?.(stamp + 1000 / 60);
    }
    assert.equal(requested, 135);
    assert.equal(resolutionScale(), 1);
    for (let frame = 0; frame < 90; frame++) {
      stamp += 1000 / 30;
      noteFrame(stamp);
      next?.(stamp + 1000 / 30);
    }
    assert.ok(resolutionScale() < 1, "sustained missed display frames reduce the resolution");
    for (let frame = 0; frame < 600; frame++) {
      stamp += 1000 / 60;
      noteFrame(stamp);
      next?.(stamp + 1000 / 60);
    }
    assert.equal(resolutionScale(), 1, "smooth display frames restore the full resolution");
  } finally { vi.unstubAllGlobals(); }
});
