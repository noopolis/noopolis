import assert from "node:assert/strict";
import { test } from "vitest";
import { cloudGovernor, cloudLevels, levelAt, tierLevel, topLevel, viewLevel } from "./city-weather-quality.ts";

// Frames `gap` ms apart for `ms` ms from `start`; the level after each.
function run(governor: ReturnType<typeof cloudGovernor>, start: number, ms: number, gap: number): number[] {
  const levels: number[] = [];
  for (let now = start; now < start + ms; now += gap) levels.push(governor.note(now));
  return levels;
}

test("cloud levels cost less going down: smaller buffer, fewer octaves and steps, noise kept longer", () => {
  for (let i = 1; i < cloudLevels.length; i++) {
    const lower = levelAt(i - 1), upper = levelAt(i);
    assert.ok(lower.buffer <= upper.buffer && lower.octaves < upper.octaves && lower.steps < upper.steps && lower.refresh > upper.refresh);
  }
  assert.equal(levelAt(99), levelAt(topLevel));
  assert.equal(levelAt(-3), levelAt(0));
  assert.ok(tierLevel("high") > tierLevel("medium") && tierLevel("medium") > tierLevel("low"));
  assert.equal(viewLevel(3, 5000, 1000), 2, "far out, one level less");
  assert.equal(viewLevel(3, 500, 1000), 3);
});

test("the governor steps down one level at a time while frames run over budget and back up with headroom", () => {
  const governor = cloudGovernor(() => topLevel, 2000);
  assert.equal(governor.level, topLevel);
  // 30 fps: over budget. One step per hold, never two at once.
  const slow = run(governor, 0, 9000, 1000 / 30);
  assert.equal(slow.at(-1), 0, "down to the lowest level");
  for (let i = 1; i < slow.length; i++) assert.ok((slow[i - 1] ?? 0) - (slow[i] ?? 0) <= 1);
  const firstDrop = slow.findIndex((l) => l < topLevel), secondDrop = slow.findIndex((l) => l < topLevel - 1);
  assert.ok((secondDrop - firstDrop) * 1000 / 30 >= 2000, "a step down waits the hold");
  // 60 fps: headroom. It climbs back, slower than it fell.
  const lastDrop = slow.findIndex((l) => l === 0) * 1000 / 30;
  const fast = run(governor, 9000, 40000, 1000 / 60);
  assert.equal(fast.at(-1), topLevel, "back to the tier's level");
  const up = 9000 + fast.findIndex((l) => l > 0) * 1000 / 60;
  assert.ok(up - lastDrop >= 4000, "a step up waits twice the hold");
  // In between (50 fps) it holds.
  const steady = run(governor, 49000, 10000, 1000 / 50);
  assert.ok(steady.every((l) => l === topLevel));
});

test("the governor never climbs above the tier's level, and follows it down", () => {
  let ceiling = 2;
  const governor = cloudGovernor(() => ceiling, 2000);
  assert.ok(run(governor, 0, 30000, 1000 / 60).every((l) => l <= 2));
  ceiling = 1;
  assert.equal(governor.note(30001), 1);
  assert.equal(governor.level, 1);
});
