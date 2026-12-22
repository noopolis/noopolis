import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import { eyeCamera, sceneCamera } from "../layout/index.ts";
import {
  AUTO_EXPOSURE, cameraAltitudeMetres, createAdaptationClockState, exposureStopLimits,
  exposureStrength, resolveAdaptationStep,
} from "./auto-exposure.ts";
import {
  EXPOSURE_ADAPT_FRAGMENT_SHADER, HIST_REDUCE_FRAGMENT_SHADER,
  HIST_ROW_FRAGMENT_SHADER, LUM_DOWNSAMPLE_FRAGMENT_SHADER,
} from "./auto-exposure-shaders.ts";

describe("auto-exposure altitude and enclosure gating", () => {
  test("full strength at eye height (<=4 m) or indoors, fading smoothly to zero at 40 m", () => {
    assert.deepEqual(exposureStrength(0, false), { base: 1, roofBoost: 1 });
    assert.deepEqual(exposureStrength(1.65, false), { base: 1, roofBoost: 1 });
    assert.deepEqual(exposureStrength(4, false), { base: 1, roofBoost: 1 });

    const mid = exposureStrength(22, false);
    assert.ok(mid.base > 0.3 && mid.base < 0.7, `22 m base strength ${mid.base} in (0.3, 0.7)`);

    // 40 m and above: aerial views stay exactly as today (base = 0, roofBoost = 0).
    assert.deepEqual(exposureStrength(40, false), { base: 0, roofBoost: 0 });
    assert.deepEqual(exposureStrength(120, false), { base: 0, roofBoost: 0 });

    // Inside a building or train stays at full strength regardless of floor height.
    assert.deepEqual(exposureStrength(12, true), { base: 1, roofBoost: 1 });
    assert.deepEqual(exposureStrength(50, true), { base: 1, roofBoost: 1 });

    // Elevated viaduct hall (~10 m) retains roofBoost = 1 for enclosed ceiling detection.
    const viaduct = exposureStrength(10, false);
    assert.equal(viaduct.roofBoost, 1);
    assert.ok(viaduct.base > 0.85);
  });

  test("cameraAltitudeMetres converts perspective eye height relative to groundY and parallel scale", () => {
    const groundY = 0.3;
    const eye165 = eyeCamera([0, groundY + 1.65 / CITY_UNIT, 0], 0, 0, 50, 1280, 720);
    assert.ok(Math.abs(cameraAltitudeMetres(eye165, groundY) - 1.65) < 1e-4);

    const hillyEye = eyeCamera([10, 12 + 1.65 / CITY_UNIT, 20], 0, 0, 50, 1280, 720);
    hillyEye.perspective!.groundY = 12;
    assert.ok(Math.abs(cameraAltitudeMetres(hillyEye, groundY) - 1.65) < 1e-4);

    const aerial = eyeCamera([0, groundY + 45 / CITY_UNIT, 0], 0, 0.5, 50, 1280, 720);
    assert.ok(cameraAltitudeMetres(aerial, groundY) >= 44.9);

    const orthoAerial = sceneCamera([-200, 200, -200, 200], 20, { yaw: 0.6, tilt: 0.5, zoom: 1, orbitPan: { x: 0, y: 0 } }, 1280, 720);
    assert.ok(cameraAltitudeMetres(orthoAerial, groundY) > 40);
  });
});

describe("auto-exposure stop limits and night guard", () => {
  test("limits daylight to [-0.7, +1.6] stops and night (23:00) to at most +0.4 stops", () => {
    const [dayMin, dayMax] = exposureStopLimits(0);
    assert.equal(dayMin, -0.7);
    assert.equal(dayMax, 1.6);

    const [nightMin, nightMax] = exposureStopLimits(1);
    assert.equal(nightMin, -0.7);
    assert.ok(nightMax > 0 && nightMax <= 0.4, `night max stops ${nightMax} must stay <= 0.4`);

    const [, duskMax] = exposureStopLimits(0.5);
    assert.ok(duskMax > nightMax && duskMax < 1.6);
  });
});

describe("auto-exposure temporal determinism and frozen clock snapping", () => {
  test("snaps immediately on first frame, frozen capture clock, frozen wall clock, or camera cut", () => {
    const view = eyeCamera([0, 1, 0], 0, 0, 50, 1280, 720);
    const state = createAdaptationClockState();

    // First frame snaps to final exposure immediately.
    const first = resolveAdaptationStep(state, { view, nightGlow: 0, clock: 10, captureMode: true, nowMs: 1000 });
    assert.equal(first.snap, true);

    // Same frozen clock in capture mode snaps immediately (repeatable stills).
    const still = resolveAdaptationStep(state, { view, nightGlow: 0, clock: 10, captureMode: true, nowMs: 1050 });
    assert.equal(still.snap, true);

    // Advancing clock in capture mode uses exact deterministic clock delta (repeatable recordings).
    const rec = resolveAdaptationStep(state, { view, nightGlow: 0, clock: 10.05, captureMode: true, nowMs: 1200 });
    assert.equal(rec.snap, false);
    assert.ok(Math.abs(rec.dt - 0.05) < 1e-6);

    // Interactive live walk advances smoothly by wall clock.
    const live = resolveAdaptationStep(state, { view, nightGlow: 0, clock: 10.1, captureMode: false, nowMs: 1216 });
    assert.equal(live.snap, false);
    assert.ok(Math.abs(live.dt - 0.016) < 1e-6);

    // Frozen wall clock (e.g. paused Playwright clock) snaps immediately.
    const frozenWall = resolveAdaptationStep(state, { view, nightGlow: 0, clock: 10.1, captureMode: false, nowMs: 1216 });
    assert.equal(frozenWall.snap, true);

    // Teleporting across the city (>20 units) snaps immediately.
    const farView = eyeCamera([100, 1, 0], 0, 0, 50, 1280, 720);
    const cut = resolveAdaptationStep(state, { view: farView, nightGlow: 0, clock: 10.2, captureMode: false, nowMs: 1232 });
    assert.equal(cut.snap, true);

    // Jumping from day to night snaps immediately.
    const nightJump = resolveAdaptationStep(state, { view: farView, nightGlow: 1, clock: 10.25, captureMode: false, nowMs: 1248 });
    assert.equal(nightJump.snap, true);
  });

  test("asymmetric time constants are 0.6 s to brighter and 1.2 s to darker", () => {
    assert.equal(AUTO_EXPOSURE.tauBrighterSec, 0.6);
    assert.equal(AUTO_EXPOSURE.tauDarkerSec, 1.2);
  });
});

describe("auto-exposure GLSL shaders", () => {
  test("implement center-weighted log luminance, 95th-percentile top-5% trim, and asymmetric adaptation", () => {
    assert.ok(LUM_DOWNSAMPLE_FRAGMENT_SHADER.includes("log2("));
    assert.ok(LUM_DOWNSAMPLE_FRAGMENT_SHADER.includes("exp(-0.5 * dot(p, p))"));
    assert.ok(LUM_DOWNSAMPLE_FRAGMENT_SHADER.includes("tDepth"));
    assert.ok(HIST_ROW_FRAGMENT_SHADER.includes("texelFetch(tLum"));
    assert.ok(HIST_REDUCE_FRAGMENT_SHADER.includes("texelFetch(tHistRow"));
    assert.ok(EXPOSURE_ADAPT_FRAGMENT_SHADER.includes("totalW * 0.95"));
    assert.ok(EXPOSURE_ADAPT_FRAGMENT_SHADER.includes("targetStops > prevStops ? uTiming.y : uTiming.z"));
  });
});
