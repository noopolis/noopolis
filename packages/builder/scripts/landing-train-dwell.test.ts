import assert from "node:assert/strict";
import { test } from "vitest";
import { LANDING_SHOTS, type LandingShot } from "./landing-shots.ts";
import { analyzeTrafficTrace } from "./landing-media-verify.ts";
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

// Builds a 120-frame (5s @ 24fps) moving-camera S7 arrival (frames 10..44), world-stable dwell (45..79),
// and departure (80..109) while a camera dolly continuously shifts screen coordinates during dwell.
function buildCinematicTrainFrames(opts: {
  dollyPxPerFrame?: number;
  dwellRatio?: number;
  dwellStopped?: boolean;
  dwellWorldStep?: number;
  freezeWorld?: boolean;
  omitArrival?: boolean;
  omitDeparture?: boolean;
  splitIdentity?: boolean;
} = {}): TrafficFrame[] {
  const total = 120;
  const dolly = opts.dollyPxPerFrame ?? 2.5;
  const dwellRatio = opts.dwellRatio ?? 0.28;
  const dwellStopped = opts.dwellStopped ?? true;
  const dwellStep = opts.dwellWorldStep ?? 0;

  return Array.from({ length: total }, (_, frame): TrafficFrame => {
    if (!opts.omitArrival && frame < 10) return { frame, items: [] };
    if (!opts.omitDeparture && frame >= 110) return { frame, items: [] };

    let worldX: number;
    let stopped = false;
    let id = "line-s7/1";
    if (opts.freezeWorld) {
      worldX = -308.8;
      stopped = true;
    } else if (frame < 45) {
      worldX = opts.omitArrival ? -308.8 : -348.8 + (frame - 10) * (40 / 35);
      stopped = Boolean(opts.omitArrival);
      if (opts.splitIdentity) id = "line-s7/arrive";
    } else if (frame < 80) {
      worldX = -308.8 + (frame - 45) * dwellStep;
      stopped = dwellStopped;
      if (opts.splitIdentity) id = "line-s7/dwell";
    } else {
      worldX = opts.omitDeparture ? -308.8 : -308.8 + (frame - 79) * 0.8;
      stopped = Boolean(opts.omitDeparture);
      if (opts.splitIdentity) id = "line-s7/depart";
    }

    const screenX = 960 + frame * dolly;
    const sample = { id, mode: "train", x: screenX, y: 540, depth: 8, at: [worldX, 3.3, -85.6], stopped, service: "s7" };
    const inDwell = frame >= 45 && frame < 80;
    return {
      frame,
      items: [sample],
      ...(inDwell && frame % 6 === 0 && dwellRatio > 0
        ? { visible: [{ id, ratio: dwellRatio, stopped }] }
        : {}),
    };
  });
}

test("moving-camera train dwell accepts legitimate dolly arrival, world-stable dwell and departure", () => {
  const frames = buildCinematicTrainFrames({ dollyPxPerFrame: 3.0, dwellRatio: 0.28 });
  assert.deepEqual(runAnalyze(frames, movingTrainShot), []);
  // Locked camera with same world trace and 0 dolly also passes with full 15% guard.
  const lockedFrames = buildCinematicTrainFrames({ dollyPxPerFrame: 0, dwellRatio: 0.28 });
  assert.deepEqual(runAnalyze(lockedFrames, lockedTrainShot), []);
});

test("moving-camera train dwell rejects fake stationary, tracking-frozen, occluded, split-id and truncated runs", () => {
  // 1. Fake stationary train sitting at platform while camera dollies past.
  const fakeStationary = buildCinematicTrainFrames({ freezeWorld: true, omitArrival: true, omitDeparture: true, dollyPxPerFrame: 4.0 });
  assert.ok(runAnalyze(fakeStationary, movingTrainShot).some((e) => e.includes("covered 15%")), "fake stationary must fail");

  // 2a. Moving train tracked by camera (screen frozen, stopped=false).
  const trackedNotStopped = buildCinematicTrainFrames({ dollyPxPerFrame: 0, dwellStopped: false, dwellWorldStep: 0.6 });
  assert.ok(runAnalyze(trackedNotStopped, movingTrainShot).some((e) => e.includes("covered 15%")), "tracked moving train must fail");

  // 2b. Moving train tracked by camera with spoofed stopped=true while world position still moves.
  const trackedSpoofedFlag = buildCinematicTrainFrames({ dollyPxPerFrame: 0, dwellStopped: true, dwellWorldStep: 0.6 });
  assert.ok(runAnalyze(trackedSpoofedFlag, movingTrainShot).some((e) => e.includes("covered 15%")), "world-moving spoofed stopped must fail");

  // 3. Occluded train (below 15% stopped coverage).
  const occluded = buildCinematicTrainFrames({ dwellRatio: 0.08 });
  assert.ok(runAnalyze(occluded, movingTrainShot).some((e) => e.includes("covered 15%")), "occluded train must fail");
  assert.ok(runAnalyze(occluded, lockedTrainShot).some((e) => e.includes("covered 15%")), "locked occluded train must fail");

  // 4. Missing arrival (already stopped at frame 0).
  const noArrival = buildCinematicTrainFrames({ omitArrival: true });
  assert.ok(runAnalyze(noArrival, movingTrainShot).some((e) => e.includes("covered 15%")), "missing arrival must fail");

  // 5. Missing departure (never leaves after dwell).
  const noDeparture = buildCinematicTrainFrames({ omitDeparture: true });
  assert.ok(runAnalyze(noDeparture, movingTrainShot).some((e) => e.includes("covered 15%")), "missing departure must fail");

  // 6. Different train identities for arrival, dwell and departure.
  const splitId = buildCinematicTrainFrames({ splitIdentity: true });
  assert.ok(runAnalyze(splitId, movingTrainShot).some((e) => e.includes("covered 15%")), "split train identity must fail");
});
