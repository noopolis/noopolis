import assert from "node:assert/strict";
import { test } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import { LANDING_SHOTS, type LandingShot } from "./landing-shots.ts";
import { analyzeTrafficTrace } from "./landing-media-verify.ts";
import { worldMeters } from "./landing-train-dwell.ts";
import type { TrafficFrame } from "./landing-traffic-capture.ts";

const baseTrainShot = LANDING_SHOTS.find((shot) => shot.id === "berlin-friedrichstrasse-platform")!;
const movingTrainShot: LandingShot = { ...baseTrainShot, lockedCamera: false, durationSec: 5, fps: 24 };
const lockedTrainShot: LandingShot = { ...baseTrainShot, lockedCamera: true, durationSec: 5, fps: 24 };

function runAnalyze(frames: readonly TrafficFrame[], shot: LandingShot): string[] {
  const errors: string[] = [];
  analyzeTrafficTrace(frames, shot, 0, (ok, src, reason) => {
    if (!ok) errors.push(`${src}: ${reason}`);
  });
  return errors;
}

// Builds a 120-frame (5s @ 24fps) train arrival (frames 10..44), world-stable dwell (45..79),
// and departure (80..109) with trace visibility sampled on the 6-frame cadence.
function buildCinematicTrainFrames(opts: {
  dollyPxPerFrame?: number;
  motionPxSpan?: number;
  approachRatio?: number;
  dwellRatio?: number;
  departureRatio?: number;
  dwellStopped?: boolean;
  dwellWorldStep?: number;
  freezeWorld?: boolean;
  omitArrival?: boolean;
  omitDeparture?: boolean;
  splitIdentity?: boolean;
} = {}): TrafficFrame[] {
  const total = 120;
  const dolly = opts.dollyPxPerFrame ?? 2.5;
  const motionPxSpan = opts.motionPxSpan ?? 240;
  const approachRatio = opts.approachRatio ?? 0.12;
  const dwellRatio = opts.dwellRatio ?? 0.28;
  const departureRatio = opts.departureRatio ?? 0.18;
  const dwellStopped = opts.dwellStopped ?? true;
  const dwellStep = opts.dwellWorldStep ?? 0;

  return Array.from({ length: total }, (_, frame): TrafficFrame => {
    if (!opts.omitArrival && frame < 10) return { frame, items: [] };
    if (!opts.omitDeparture && frame >= 110) return { frame, items: [] };

    let worldX: number;
    let stopped = false;
    let id = "line-s7/1";
    let phaseRatio = 0;
    let progress = 0.5;
    if (opts.freezeWorld) {
      worldX = -308.8;
      stopped = true;
      phaseRatio = dwellRatio;
    } else if (frame < 45) {
      worldX = opts.omitArrival ? -308.8 : -348.8 + (frame - 10) * (40 / 35);
      stopped = Boolean(opts.omitArrival);
      phaseRatio = stopped ? dwellRatio : approachRatio;
      progress = opts.omitArrival ? 0.5 : (frame - 10) / 70;
      if (opts.splitIdentity) id = "line-s7/arrive";
    } else if (frame < 80) {
      worldX = -308.8 + (frame - 45) * dwellStep;
      stopped = dwellStopped;
      phaseRatio = dwellRatio;
      progress = 0.5;
      if (opts.splitIdentity) id = "line-s7/dwell";
    } else {
      worldX = opts.omitDeparture ? -308.8 : -308.8 + (frame - 79) * 0.8;
      stopped = Boolean(opts.omitDeparture);
      phaseRatio = stopped ? dwellRatio : departureRatio;
      progress = opts.omitDeparture ? 0.5 : 0.5 + (frame - 79) / 60;
      if (opts.splitIdentity) id = "line-s7/depart";
    }

    const screenX = 800 + progress * motionPxSpan + frame * dolly;
    const sample = { id, mode: "train", x: screenX, y: 540, depth: 8, at: [worldX, 3.3, -85.6], stopped, service: "s7" };
    const isCadence = frame % 6 === 0 || frame === total - 1;
    return {
      frame,
      items: [sample],
      ...(isCadence && phaseRatio > 0
        ? { visible: [{ id, ratio: phaseRatio, stopped }] }
        : {}),
    };
  });
}

test("worldMeters converts city world units using CITY_UNIT and accepts legitimate moving and locked train runs", () => {
  assert.equal(CITY_UNIT, 2.4);
  assert.equal(worldMeters([0, 0, 0], [1, 0, 0]), 2.4);
  assert.equal(worldMeters([0, 0, 0], [3, 0, 4]), 12);

  const movingFrames = buildCinematicTrainFrames({ dollyPxPerFrame: 3.0, dwellRatio: 0.28 });
  assert.deepEqual(runAnalyze(movingFrames, movingTrainShot), []);

  const lockedFrames = buildCinematicTrainFrames({ dollyPxPerFrame: 0, motionPxSpan: 240, dwellRatio: 0.28 });
  assert.deepEqual(runAnalyze(lockedFrames, lockedTrainShot), []);
});

test("train dwell rejects tiny locked motion, occluded approach/exit, fake stationary, tracking-frozen and split runs", () => {
  // 1. Locked camera with < 100px projected movement must fail even with valid world travel and coverage.
  const tinyLockedSpan = buildCinematicTrainFrames({ dollyPxPerFrame: 0, motionPxSpan: 40, dwellRatio: 0.28 });
  assert.ok(runAnalyze(tinyLockedSpan, lockedTrainShot).some((e) => e.includes("covered 15%")), "locked <100px span must fail");

  // 2. Invisible/occluded approach (zero moving visibility before dwell).
  const occludedApproach = buildCinematicTrainFrames({ approachRatio: 0 });
  assert.ok(runAnalyze(occludedApproach, movingTrainShot).some((e) => e.includes("covered 15%")), "occluded approach must fail");

  // 3. Invisible/occluded departure (zero moving visibility after dwell).
  const occludedDeparture = buildCinematicTrainFrames({ departureRatio: 0 });
  assert.ok(runAnalyze(occludedDeparture, movingTrainShot).some((e) => e.includes("covered 15%")), "occluded departure must fail");

  // 4. Fake stationary train sitting at platform while camera dollies past.
  const fakeStationary = buildCinematicTrainFrames({ freezeWorld: true, omitArrival: true, omitDeparture: true, dollyPxPerFrame: 4.0 });
  assert.ok(runAnalyze(fakeStationary, movingTrainShot).some((e) => e.includes("covered 15%")), "fake stationary must fail");

  // 5a. Moving train tracked by camera (screen frozen, stopped=false).
  const trackedNotStopped = buildCinematicTrainFrames({ dollyPxPerFrame: 0, motionPxSpan: 0, dwellStopped: false, dwellWorldStep: 0.6 });
  assert.ok(runAnalyze(trackedNotStopped, movingTrainShot).some((e) => e.includes("covered 15%")), "tracked moving train must fail");

  // 5b. Moving train tracked by camera with spoofed stopped=true while world position still moves.
  const trackedSpoofedFlag = buildCinematicTrainFrames({ dollyPxPerFrame: 0, motionPxSpan: 0, dwellStopped: true, dwellWorldStep: 0.6 });
  assert.ok(runAnalyze(trackedSpoofedFlag, movingTrainShot).some((e) => e.includes("covered 15%")), "world-moving spoofed stopped must fail");

  // 6. Occluded dwell (below 15% stopped coverage).
  const occluded = buildCinematicTrainFrames({ dwellRatio: 0.08 });
  assert.ok(runAnalyze(occluded, movingTrainShot).some((e) => e.includes("covered 15%")), "occluded train must fail");
  assert.ok(runAnalyze(occluded, lockedTrainShot).some((e) => e.includes("covered 15%")), "locked occluded train must fail");

  // 7. Missing arrival or missing departure or split identity.
  assert.ok(runAnalyze(buildCinematicTrainFrames({ omitArrival: true }), movingTrainShot).some((e) => e.includes("covered 15%")));
  assert.ok(runAnalyze(buildCinematicTrainFrames({ omitDeparture: true }), movingTrainShot).some((e) => e.includes("covered 15%")));
  assert.ok(runAnalyze(buildCinematicTrainFrames({ splitIdentity: true }), movingTrainShot).some((e) => e.includes("covered 15%")));
});
