import assert from "node:assert/strict";
import { test } from "vitest";
import {
  formatClockMinute,
  LANDING_EXAMPLE_SHOTS,
  LANDING_SHOTS,
  resolveLandingClocks,
  sampleShotFrameClocks,
  validateLandingShots,
  type LandingShot,
} from "./landing-shots.ts";

test("default shots preserve backwards-compatible clock rates and zero independent weather override", () => {
  const amsterdam = LANDING_SHOTS.find((shot) => shot.id === "amsterdam-canals")!;
  const clocks = resolveLandingClocks(amsterdam);
  assert.equal(clocks.simulationSpeed, amsterdam.speed);
  assert.equal(clocks.daylightStartMinute, 15 * 60 + 50);
  assert.equal(clocks.daylightSweepMinutes, amsterdam.lightingSweepMinutes);
  assert.equal(clocks.crossesMidnight, false);
  assert.equal(clocks.hasIndependentWeather, false);

  const mid = sampleShotFrameClocks(amsterdam, 0.5);
  assert.equal(mid.daylightMinute, 15 * 60 + 50 + amsterdam.lightingSweepMinutes * 0.5);
  assert.equal(mid.weather, undefined);
});

test("independent simulation, daylight and weather rates decouple train speed from day-to-night and storm", () => {
  const example = LANDING_EXAMPLE_SHOTS.find((shot) => shot.id === "berlin-friedrichstrasse-dusk-rain");
  assert.ok(example, "expected runnable dusk-rain example shot");
  assert.deepEqual(validateLandingShots([example]), []);

  const clocks = resolveLandingClocks(example);
  assert.equal(clocks.simulationSpeed, 1);
  assert.equal(clocks.daylightStartMinute, 16 * 60 + 30);
  assert.equal(clocks.daylightSweepMinutes, 4 * 60);
  assert.equal(clocks.weatherSpeed, 12);
  assert.equal(clocks.hasIndependentWeather, true);

  const start = sampleShotFrameClocks(example, 0);
  const mid = sampleShotFrameClocks(example, 0.5);
  const rainPeak = sampleShotFrameClocks(example, 2 / 3);
  const end = sampleShotFrameClocks(example, 1);

  assert.equal(formatClockMinute(start.daylightMinute), "16:30");
  assert.equal(formatClockMinute(mid.daylightMinute), "18:30");
  assert.equal(formatClockMinute(end.daylightMinute), "20:30");
  assert.equal(end.simSeconds, example.durationSec * 1);
  assert.equal(end.weatherTimeSec, example.durationSec * 12);
  assert.ok((start.weather?.rain ?? 1) < 0.05);
  assert.ok((rainPeak.weather?.rain ?? 0) > 0.85, `expected heavy rain at rain waypoint, got ${rainPeak.weather?.rain}`);
  assert.ok((end.weather?.wet ?? 0) > 0.2, `expected lingering wet ground after rain, got ${end.weather?.wet}`);
});

test("daylight endTime wraps cleanly across midnight", () => {
  const base = LANDING_SHOTS[0]!;
  const midnightShot: LandingShot = {
    ...base,
    id: "amsterdam-midnight",
    clocks: {
      simulationSpeed: 1,
      daylight: { startTime: "23:15", endTime: "00:45" },
    },
  };
  assert.deepEqual(validateLandingShots([midnightShot]), []);
  const clocks = resolveLandingClocks(midnightShot);
  assert.equal(clocks.daylightSweepMinutes, 90);
  assert.equal(clocks.crossesMidnight, true);

  assert.equal(formatClockMinute(sampleShotFrameClocks(midnightShot, 0).daylightMinute), "23:15");
  assert.equal(formatClockMinute(sampleShotFrameClocks(midnightShot, 0.5).daylightMinute), "00:00");
  assert.equal(formatClockMinute(sampleShotFrameClocks(midnightShot, 1).daylightMinute), "00:45");
});

test("preview and full capture evaluate identical deterministic waypoints and speed-invariant cloud integrals at matching t", () => {
  const example = LANDING_EXAMPLE_SHOTS[0]!;
  const fastSim: LandingShot = {
    ...example,
    clocks: { ...example.clocks, simulationSpeed: 300 },
  };
  for (const t of [0, 0.25, 0.5, 0.75, 1]) {
    const a = sampleShotFrameClocks(example, t);
    const b = sampleShotFrameClocks(fastSim, t);
    assert.deepEqual(a, sampleShotFrameClocks(example, t));
    assert.deepEqual(a.cloudState, b.cloudState);
    assert.equal(a.weatherTimeSec, b.weatherTimeSec);
    assert.equal(a.daylightMinute, b.daylightMinute);
  }
  const mid = sampleShotFrameClocks(example, 0.5);
  assert.ok((mid.cloudState?.evolve ?? 0) > 0);
  assert.ok(Math.hypot(mid.cloudState?.driftX ?? 0, mid.cloudState?.driftZ ?? 0) > 50);
  assert.equal(sampleShotFrameClocks(LANDING_SHOTS[0]!, 0.5).cloudState, undefined);
});

test("validation rejects contradictory or out-of-range independent clock settings", () => {
  const base = LANDING_SHOTS[0]!;
  const withClocks = (clocks: NonNullable<LandingShot["clocks"]>): LandingShot => ({ ...base, clocks });

  assert.ok(validateLandingShots([withClocks({ simulationSpeed: 0 })]).some((e) => e.includes("simulationSpeed")));
  assert.ok(
    validateLandingShots([withClocks({ daylight: { startTime: "16:00", endTime: "21:00", sweepMinutes: 60 } })])
      .some((e) => e.includes("at most one")),
  );
  assert.ok(
    validateLandingShots([withClocks({ daylight: { startTime: "16:00", endTime: "16:00" } })])
      .some((e) => e.includes("differs from startTime")),
  );
  assert.ok(
    validateLandingShots([withClocks({ weather: { speed: -2 } })])
      .some((e) => e.includes("weather.speed")),
  );
  assert.ok(
    validateLandingShots([withClocks({ weather: { states: [] } })])
      .some((e) => e.includes("weather.states")),
  );
});
