import assert from "node:assert/strict";
import { test } from "vitest";
import { cameraPath, cameraPathDistance, easedTravel, LANDING_SHOTS, sampleCameraPath } from "./landing-shots.ts";

test("sampleCameraPath interpolates smoothly between endpoints and rises in 3D", () => {
  const path = [
    { t: 0, anchor: [0, 8, 0] as const, yaw: 0, tilt: 0.32, zoom: 12 },
    { t: 0.5, anchor: [50, 28, 50] as const, yaw: 0.4, tilt: 0.28, zoom: 10 },
    { t: 1, anchor: [100, 48, 100] as const, yaw: 0.8, tilt: 0.24, zoom: 16 },
  ];
  const start = sampleCameraPath(path, 0);
  const mid = sampleCameraPath(path, 0.5);
  const end = sampleCameraPath(path, 1);

  assert.deepEqual(start.anchor, [0, 8, 0]);
  assert.deepEqual(end.anchor, [100, 48, 100]);
  assert.ok(mid.anchor[0] > 40 && mid.anchor[0] < 60);
  assert.ok(mid.anchor[1] > 20 && mid.anchor[1] < 36);
  assert.ok(Math.abs(mid.zoom - 10) < 0.01);
  assert.ok(cameraPathDistance(path) >= Math.hypot(100, 40, 100) - 1e-9);
});

test("eased travel starts and ends moving, peaks mid-shot and never jerks", () => {
  const speed = (t: number): number => (easedTravel(t + 1e-4) - easedTravel(t - 1e-4)) / 2e-4;
  assert.equal(easedTravel(0), 0);
  assert.ok(Math.abs(easedTravel(1) - 1) < 1e-12);
  assert.ok(speed(0.001) > 0.2 && speed(0.999) > 0.2, "the camera never stands still at a cut");
  assert.ok(speed(0.5) > 1.5 * speed(0.02), "the move eases out of the cut and into the dissolve");
  for (let t = 0.01; t < 0.99; t += 0.01) assert.ok(Math.abs(speed(t + 0.01) - speed(t)) < 0.05, `speed jumps at ${t}`);
});

test("every landing shot travels a real world distance and declares valid keyframes", () => {
  assert.equal(new Set(LANDING_SHOTS.map((shot) => shot.id)).size, LANDING_SHOTS.length);
  for (const shot of LANDING_SHOTS) {
    assert.equal(shot.kind, "video", `${shot.id} must be a video clip`);
    assert.ok(shot.keyframes.length >= 2, `${shot.id} must have >= 2 keyframes`);
    assert.ok(shot.speed >= 1 && shot.speed <= 3, `${shot.id} speed ${shot.speed}x`);
    const sample = cameraPath(shot.keyframes);
    if (shot.lockedCamera) {
      assert.deepEqual(sample(0), sample(0.5));
      assert.deepEqual(sample(0), sample(1));
    } else {
      // Frame to frame, the camera's speed changes smoothly: no keyframe kinks its travel or its turn.
      const count = Math.round(shot.durationSec * shot.fps) - 1;
      const poses = Array.from({ length: count + 1 }, (_, i) => sample(i / count));
      const step = (i: number): number => {
        const [x, y, z] = poses[i]!.anchor, [nx, ny, nz] = poses[i + 1]!.anchor;
        return Math.hypot(nx - x, ny - y, nz - z) + Math.abs(poses[i + 1]!.yaw - poses[i]!.yaw) * 100;
      };
      const steps = Array.from({ length: count }, (_, i) => step(i));
      const peak = Math.max(...steps);
      for (let i = 1; i < count; i++) assert.ok(Math.abs(steps[i]! - steps[i - 1]!) < 0.06 * peak, `${shot.id} jerks at frame ${i}`);
    }
    const travel = cameraPathDistance(shot.keyframes);
    assert.ok(travel >= shot.minWorldTravel, `${shot.id} travels ${travel.toFixed(1)} < ${shot.minWorldTravel}`);
  }
});
