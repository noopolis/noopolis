import assert from "node:assert/strict";
import { test } from "vitest";
import { frameTransition, type LiveFrame } from "../../simulation/live/index.ts";
import { applyCaptureFrameOverrides, daylightAtMinute, settledFrame } from "./capture-lighting.ts";
import { stepIntervalMs } from "./live-speed.ts";

test("daylightAtMinute wraps across midnight and brightens through midday", () => {
  const dawn = daylightAtMinute(6 * 60);
  const noon = daylightAtMinute(12 * 60);
  const dusk = daylightAtMinute(18 * 60);
  const dark = daylightAtMinute(20 * 60 + 30);
  assert.ok(noon.light > dawn.light);
  assert.ok(noon.light > dusk.light);
  assert.ok(dusk.light > dark.light);
  assert.equal(dusk.phase, "dusk");
  assert.equal(dark.phase, "night");
  assert.deepEqual(daylightAtMinute(-60), daylightAtMinute(23 * 60));
  assert.deepEqual(daylightAtMinute(1440 + 45), daylightAtMinute(45));
});

test("applyCaptureFrameOverrides decouples daylight and weather while preserving real tick", () => {
  const base: LiveFrame = {
    tick: 42,
    loop: 0,
    agents: [],
    weather: { cloud: 0.08, rain: 0, wet: 0, sun: 0.92, wind: 0.12, direction: 50 },
  };
  const next = applyCaptureFrameOverrides(base, {
    fraction: 0.5,
    minute: 21 * 60 + 30,
    weather: { cloud: 0.98, rain: 1, wet: 0.65, sun: 0, wind: 0.6, direction: 78 },
    rainTime: 96,
    weatherSpeed: 12,
    weatherSnap: true,
  }, 15_000);
  assert.equal(next.tick, 42);
  assert.equal(next.daylight?.phase, "night");
  assert.equal(next.daylight?.minute, 21 * 60 + 30);
  assert.equal(next.weather?.rain, 1);
  assert.equal(next.weather?.wet, 0.65);
  assert.equal(next.weather?.sun, 0);
  assert.equal(next.rainTime, 96);
  assert.equal(next.cloudSecPerTick, 180);
  assert.equal(next.weatherSnap, true);
});

test("capture weatherSpeed keeps cloud seconds per playback second invariant across simulation speeds 0.5x..300x", () => {
  const base: LiveFrame = {
    tick: 617,
    loop: 0,
    agents: [],
    weather: { cloud: 0.62, rain: 0, wet: 0, sun: 0.38, wind: 0.22, direction: 57 },
  };
  const requestedWeatherSpeed = 12;
  for (const simulationSpeed of [0.5, 1, 2, 10, 60, 300]) {
    const stepMs = stepIntervalMs(0.25, simulationSpeed);
    const frame = applyCaptureFrameOverrides(base, {
      fraction: 1,
      minute: 17 * 60 + 30,
      weather: base.weather!,
      rainTime: 36,
      weatherSpeed: requestedWeatherSpeed,
      weatherSnap: true,
    }, stepMs);
    const cloudSecPerPlaybackSec = (frame.cloudSecPerTick ?? 0) * 1000 / stepMs;
    assert.ok(
      Math.abs(cloudSecPerPlaybackSec - requestedWeatherSpeed) < 1e-9,
      `sim ${simulationSpeed}x produced ${cloudSecPerPlaybackSec} cloud-sec/playback-sec, expected ${requestedWeatherSpeed}`,
    );
  }

  // Without an explicit weatherSpeed override, cloudSecPerTick stays undefined so default playback is unchanged.
  const withoutOverride = applyCaptureFrameOverrides(base, { fraction: 1, minute: 12 * 60 }, 250);
  assert.equal(withoutOverride.cloudSecPerTick, undefined);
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
