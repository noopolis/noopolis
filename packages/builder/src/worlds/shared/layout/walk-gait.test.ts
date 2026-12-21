import assert from "node:assert/strict";
import { test } from "vitest";
import {
  createWalkGaitTracker,
  maxWalkPhasePerFrame,
  robotLegLength,
  walkArmSwing,
  walkFootLift,
  walkLegSwing,
  walkPhaseFromDistance,
  walkStepBob,
  walkStepFromDistance,
  walkStrideLength,
  walkStrideModelUnits,
} from "./walk-gait.ts";
import { trafficPoint } from "./traffic-render.ts";

const tau = 2 * Math.PI;

test("stride length is calibrated to leg geometry so planted stance matches ground distance", () => {
  assert.equal(walkStrideModelUnits, 4 * walkLegSwing);
  assert.ok(walkStrideModelUnits >= 0.9 && walkStrideModelUnits <= 1.1);
  assert.ok(walkLegSwing > 0 && walkLegSwing < robotLegLength);
  assert.equal(walkStrideLength(1), walkStrideModelUnits);
  assert.ok(Math.abs(walkStrideLength(0.72) - 0.72 * walkStrideModelUnits) < 1e-12);
  // Quarter cycle reaches peak stride (+1), half cycle returns to 0, three-quarter reaches -1.
  const s = 0.8;
  const L = walkStrideLength(s);
  assert.ok(Math.abs(walkStepFromDistance(0, s)) < 1e-12);
  assert.ok(Math.abs(walkStepFromDistance(L * 0.25, s) - 1) < 1e-12);
  assert.ok(Math.abs(walkStepFromDistance(L * 0.5, s)) < 1e-12);
  assert.ok(Math.abs(walkStepFromDistance(L * 0.75, s) + 1) < 1e-12);
  assert.ok(Math.abs(walkPhaseFromDistance(L * 100.25, s) - Math.PI / 2) < 1e-9);
});

test("gait tracker advances phase proportionally to ground distance and scales with residentScale and child", () => {
  const gait = createWalkGaitTracker();
  const scale = 0.72;
  const strideLen = walkStrideLength(scale);
  const stepDist = strideLen / 20; // 0.314 rad/frame, well below maxWalkPhasePerFrame

  // Start at x = 0 with no initial stride.
  assert.equal(gait.sample("a", { mode: "walk", moving: true, at: [0, 0, 0], scale }, 1.0), 0);
  assert.equal(gait.phaseOf("a"), 0);

  // Walk 1/4 stride in 5 sub-frames along +X.
  let lastStep = 0;
  for (let i = 1; i <= 5; i++) {
    lastStep = gait.sample("a", { mode: "walk", moving: true, at: [i * stepDist, 0, 0], scale }, 1.0 + i * 0.02);
  }
  assert.ok(Math.abs(gait.phaseOf("a") - Math.PI / 2) < 1e-9);
  assert.ok(lastStep > 0.99, "quarter stride should reach peak leg extension");

  // Walk another 1/2 stride -> reaches 3*pi/2 (opposite leg peak).
  for (let i = 6; i <= 15; i++) {
    lastStep = gait.sample("a", { mode: "walk", moving: true, at: [i * stepDist, 0, 0], scale }, 1.0 + i * 0.02);
  }
  assert.ok(Math.abs(gait.phaseOf("a") - 1.5 * Math.PI) < 1e-9);
  assert.ok(lastStep < -0.99, "three-quarter stride should reach opposite leg peak");

  // Child (0.77x scale) advances faster in phase for the same world displacement.
  gait.sample("kid", { mode: "walk", moving: true, child: true, at: [0, 0, 0], scale: 1 }, 1.0);
  gait.sample("kid", { mode: "walk", moving: true, child: true, at: [0.08, 0, 0], scale: 1 }, 1.02);
  const expectedKidPhase = (0.08 / walkStrideLength(0.77)) * tau;
  assert.ok(Math.abs(gait.phaseOf("kid") - expectedKidPhase) < 1e-9);
});

test("gait phase freezes when stationary and eases smoothly to neutral standing pose", () => {
  const gait = createWalkGaitTracker();
  gait.sample("w", { mode: "walk", moving: true, at: [0, 0, 0], scale: 1 }, 1.0);
  for (let i = 1; i <= 5; i++) {
    gait.sample("w", { mode: "walk", moving: true, at: [i * 0.05, 0, 0], scale: 1 }, 1.0 + i * 0.02);
  }
  const peakPhase = gait.phaseOf("w");
  assert.ok(peakPhase > 0.5);

  // Paused on the exact same tick holds the pose.
  const held = gait.sample("w", { mode: "walk", moving: true, at: [0.25, 0, 0], scale: 1 }, 1.10);
  assert.equal(gait.phaseOf("w"), peakPhase);
  assert.ok(Math.abs(held) > 0.9);

  // Advancing tick while stationary freezes phase and smoothly returns step to 0.
  const decays: number[] = [];
  for (let i = 1; i <= 6; i++) {
    decays.push(Math.abs(gait.sample("w", { mode: "walk", moving: true, at: [0.25, 0, 0], scale: 1 }, 1.10 + i * 0.02)));
    assert.equal(gait.phaseOf("w"), peakPhase, "phase must not advance while stationary");
  }
  assert.ok(decays[0]! < Math.abs(held));
  assert.equal(decays.at(-1), 0, "stationary walker returns cleanly to neutral standing pose");
});

test("gait phase stays bounded and caps angular velocity at high playback speeds", () => {
  const gait = createWalkGaitTracker();
  gait.sample("fast", { mode: "walk", moving: true, at: [0, 0, 0], scale: 1 }, 0);
  let prevPhase = 0;
  for (let i = 1; i <= 40; i++) {
    // Huge 60x-like frame step of 1.5 world units per frame (would be ~9.4 rad/frame uncapped).
    const step = gait.sample("fast", { mode: "walk", moving: true, at: [i * 1.5, 0, 0], scale: 1 }, i * 0.5);
    const phase = gait.phaseOf("fast");
    assert.ok(phase >= 0 && phase < tau, "phase stays wrapped in [0, 2pi)");
    assert.ok(step >= -1 && step <= 1, "step stays bounded in [-1, 1]");
    const delta = (phase - prevPhase + tau) % tau;
    assert.ok(delta <= maxWalkPhasePerFrame + 1e-9, "per-frame angular advance is capped");
    prevPhase = phase;
  }
});

test("trafficPoint applies foot swing, ground-planted back foot, opposite arm swing and subtle upper-body bob", () => {
  const base = { at: [0, 0, 0] as const, scale: 1, turn: [1, 0] as const };
  const still = { ...base, step: 0 };
  const stride = { ...base, step: 1 };

  // Right foot (+z) swings forward and lifts; left foot (-z) swings backward and stays planted on ground.
  const rightFoot = trafficPoint([0, 0.012, 0.136], stride);
  const leftFoot = trafficPoint([0, 0.012, -0.136], stride);
  assert.ok(Math.abs(rightFoot[0] - walkLegSwing) < 1e-9);
  assert.ok(Math.abs(rightFoot[1] - (0.012 + walkFootLift)) < 1e-9);
  assert.ok(Math.abs(leftFoot[0] + walkLegSwing) < 1e-9);
  assert.ok(Math.abs(leftFoot[1] - 0.012) < 1e-9, "planted foot stays on the ground");

  // Right arm (+z) swings opposite to right leg (-X).
  const rightHandStill = trafficPoint([0.03, 0.44, 0.269], still);
  const rightHandStride = trafficPoint([0.03, 0.44, 0.269], stride);
  assert.ok(rightHandStride[0] < rightHandStill[0] - walkArmSwing * 0.8);

  // Upper body bobs subtly vertically without horizontal shear.
  const headStill = trafficPoint([0, 1.0, 0], still);
  const headStride = trafficPoint([0, 1.0, 0], stride);
  assert.equal(headStride[0], headStill[0]);
  assert.ok(Math.abs(headStride[1] - (headStill[1] + walkStepBob)) < 1e-9);
});

test("route-seeded stride stays identical between continuous playback and cold seek", () => {
  const played = createWalkGaitTracker();
  const scale = 0.6;
  played.sample("w", { mode: "walk", moving: false, at: [0, 0, 0], scale }, 0);
  for (let i = 1; i <= 12; i++) {
    const pose = { mode: "walk", moving: true, at: [i * 0.45, 0, 0], scale, stride: i * 0.45 };
    const step = played.sample("w", pose, i);
    const cold = createWalkGaitTracker();
    const coldStep = cold.sample("w", pose, i);
    assert.equal(step, coldStep, `step mismatch at tick ${i}`);
    assert.equal(played.passingOf("w"), cold.passingOf("w"), `passing mismatch at tick ${i}`);
  }
  // Paused on the same tick holds the exact seeded stride, matching cold seek.
  const pausedPose = { mode: "walk", moving: true, at: [12 * 0.45, 0, 0], scale, stride: 12 * 0.45 };
  const coldPaused = createWalkGaitTracker();
  assert.equal(played.sample("w", pausedPose, 12), coldPaused.sample("w", pausedPose, 12));
  assert.equal(played.passingOf("w"), coldPaused.passingOf("w"));
  // Backward replay seek resets cleanly to the earlier seeded stride.
  const backPose = { mode: "walk", moving: true, at: [4 * 0.45, 0, 0], scale, stride: 4 * 0.45 };
  const coldBack = createWalkGaitTracker();
  assert.equal(played.sample("w", backPose, 4), coldBack.sample("w", backPose, 4));
  assert.equal(played.distanceOf("w"), 4 * 0.45);
  // Offstage clears state so returning on-stage matches a cold seek.
  assert.equal(played.sample("w", { mode: "walk", offstage: true, at: [4 * 0.45, 0, 0], scale }, 5), 0);
  const resumePose = { mode: "walk", moving: true, at: [6 * 0.45, 0, 0], scale, stride: 6 * 0.45 };
  const coldResume = createWalkGaitTracker();
  assert.equal(played.sample("w", resumePose, 6), coldResume.sample("w", resumePose, 6));
});

test("stale positive stride accumulates ground travel across pause, wait, teleport and backward seek", () => {
  const gait = createWalkGaitTracker();
  gait.sample("dog", { mode: "walk", moving: true, at: [0, 0, 0], stride: 0.1 }, 1);
  assert.equal(gait.distanceOf("dog"), 0.1);
  const startPhase = gait.phaseOf("dog");
  // Moving 0.7m with unchanged stride accumulates full travel while capping robot phase advance.
  gait.sample("dog", { mode: "walk", moving: true, at: [0.7, 0, 0], stride: 0.1 }, 2);
  assert.ok(Math.abs(gait.distanceOf("dog") - 0.8) < 1e-9);
  const phaseDelta = (gait.phaseOf("dog") - startPhase + tau) % tau;
  assert.ok(phaseDelta <= maxWalkPhasePerFrame + 1e-9);
  // Pausing on the same tick or briefly waiting with the same stride preserves distance.
  gait.sample("dog", { mode: "walk", moving: true, at: [0.7, 0, 0], stride: 0.1 }, 2);
  assert.ok(Math.abs(gait.distanceOf("dog") - 0.8) < 1e-9);
  gait.sample("dog", { mode: "walk", moving: false, at: [0.7, 0, 0], stride: 0.1 }, 3);
  assert.ok(Math.abs(gait.distanceOf("dog") - 0.8) < 1e-9);
  gait.sample("dog", { mode: "walk", moving: true, at: [1.0, 0, 0], stride: 0.1 }, 4);
  assert.ok(Math.abs(gait.distanceOf("dog") - 1.1) < 1e-9);
  // Teleport and backward tick seek both re-seed cleanly to the pose's stride.
  gait.sample("dog", { mode: "walk", moving: true, at: [20, 0, 0], stride: 0.1 }, 5);
  assert.equal(gait.distanceOf("dog"), 0.1);
  gait.sample("dog", { mode: "walk", moving: true, at: [20.5, 0, 0], stride: 0.1 }, 6);
  assert.ok(Math.abs(gait.distanceOf("dog") - 0.6) < 1e-9);
  gait.sample("dog", { mode: "walk", moving: true, at: [20.2, 0, 0], stride: 0.1 }, 3);
  assert.equal(gait.distanceOf("dog"), 0.1);
});
