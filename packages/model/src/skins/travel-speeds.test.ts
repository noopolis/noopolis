import assert from "node:assert/strict";
import { test } from "vitest";
import {
  DEFAULT_STREET_TICK,
  METERS_PER_WORLD_UNIT,
  MODE_SPEED_LIMITS_MPS,
  metersPerWorldUnit,
  modeSpeedMps,
  modeSpeedUnitsPerMinute,
  modeSpeedUnitsPerSecond,
  physicalSpeedMps,
  physicalTravelSeconds,
  physicalTravelTicks,
  worldUnitsPerMeter,
} from "./travel-speeds.ts";

test("mode speed limits match realistic urban speeds in m/s and world-units/s", () => {
  assert.equal(DEFAULT_STREET_TICK, "5s");
  assert.equal(METERS_PER_WORLD_UNIT, 1.75);
  assert.equal(metersPerWorldUnit(1), 1.75);
  assert.equal(metersPerWorldUnit(0.7), 2.5);
  assert.ok(Math.abs(worldUnitsPerMeter(1) * metersPerWorldUnit(1) - 1) < 1e-12);

  // Realistic urban speed targets:
  // Walk ~1.4 m/s, Bicycle ~4.5-5.0 m/s, Bus/Tram/Train ~8-11 m/s, Car ~11-14 m/s.
  assert.equal(modeSpeedMps("Walk"), MODE_SPEED_LIMITS_MPS.walk);
  assert.ok(modeSpeedMps("walk") >= 1.2 && modeSpeedMps("walk") <= 1.6);
  assert.ok(modeSpeedMps("Bicycle") >= 4.5 && modeSpeedMps("Bicycle") <= 5.0);
  assert.ok(modeSpeedMps("Bus") >= 8.0 && modeSpeedMps("Bus") <= 11.0);
  assert.ok(modeSpeedMps("Tram") >= 8.0 && modeSpeedMps("Tram") <= 11.0);
  assert.ok(modeSpeedMps("Train") >= 8.0 && modeSpeedMps("Train") <= 12.0);
  assert.ok(modeSpeedMps("Car") >= 11.0 && modeSpeedMps("Car") <= 14.0);

  // Aliases map to the same physical speeds.
  assert.equal(modeSpeedMps("walking"), modeSpeedMps("walk"));
  assert.equal(modeSpeedMps("cycle"), modeSpeedMps("bicycle"));
  assert.equal(modeSpeedMps("drive"), modeSpeedMps("car"));
  assert.equal(modeSpeedMps("rail"), modeSpeedMps("train"));

  // At residentScale = 1 (person ~1.0u tall), walkers move ~0.8 u/s (~0.8 body lengths/s).
  assert.ok(Math.abs(modeSpeedUnitsPerSecond("walk", 1) - 0.8) < 0.01);
  assert.ok(Math.abs(modeSpeedUnitsPerMinute("walk", 1) - 48) < 0.5);
  // At residentScale = 0.7 (neighborhood), world units scale proportionally so body-lengths/s stays constant.
  assert.ok(Math.abs(modeSpeedUnitsPerSecond("walk", 0.7) - 0.56) < 0.01);
  assert.ok(Math.abs(modeSpeedUnitsPerSecond("car", 1) - 6.857) < 0.05);
});

test("physicalTravelTicks derives realistic 1x real-time speeds from 3D path lengths", () => {
  const tickSec = 5;
  const cases: [mode: string, pathUnits: number, scale: number, minMps: number, maxMps: number][] = [
    ["walk", 66, 1, 1.25, 1.55],
    ["walk", 47, 0.7, 1.25, 1.55],
    ["bicycle", 82, 1, 4.3, 5.3],
    ["bicycle", 68, 0.7, 4.3, 5.3],
    ["bus", 50, 0.7, 7.5, 11.0],
    ["tram", 60, 1, 8.0, 11.5],
    ["car", 114, 1, 10.5, 14.0],
  ];
  for (const [mode, length, scale, minMps, maxMps] of cases) {
    const ticks = physicalTravelTicks(length, mode, tickSec, scale);
    const seconds = ticks * tickSec;
    const actualMps = physicalSpeedMps(length, seconds, scale);
    assert.ok(
      actualMps >= minMps && actualMps <= maxMps,
      `${mode} (${length}u at scale ${scale}) moved at ${actualMps.toFixed(2)} m/s, expected ${minMps}-${maxMps} m/s`,
    );
  }
  assert.equal(physicalTravelSeconds(0, "walk", 1), 0);
  assert.equal(physicalTravelTicks(0, "walk", tickSec, 1), 1);
});
