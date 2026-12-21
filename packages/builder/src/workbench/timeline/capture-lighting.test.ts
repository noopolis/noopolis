import assert from "node:assert/strict";
import { test } from "vitest";
import { frameTransition, type LiveFrame } from "../../simulation/live/index.ts";
import { daylightAtMinute, settledFrame } from "./capture-lighting.ts";

test("daylightAtMinute wraps and brightens through midday", () => {
  const dawn = daylightAtMinute(6 * 60);
  const noon = daylightAtMinute(12 * 60);
  assert.ok(noon.light > dawn.light);
  assert.deepEqual(daylightAtMinute(-60), daylightAtMinute(23 * 60));
});

test("a paused capture draws a landed step from its start, so the next paint never runs render time backwards", () => {
  const weather = { cloud: 0.08, rain: 0, wet: 0, sun: 0.92, wind: 0.12, direction: 182 };
  const before: LiveFrame = { tick: 755, loop: 0, agents: [], weather };
  const after: LiveFrame = { tick: 756, loop: 0, agents: [], weather: { ...weather, direction: 185 } };
  const sample = frameTransition(before, after, true);
  const renderTick = (frame: LiveFrame): number => frame.renderTick ?? frame.tick;
  const firstPaint = renderTick(sample?.(0.004) ?? after);
  assert.ok(renderTick(settledFrame(after, sample, true)) <= firstPaint);
  assert.equal(settledFrame(after, sample, false), after);
});
