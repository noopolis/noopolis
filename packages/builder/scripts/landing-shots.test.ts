import assert from "node:assert/strict";
import { test } from "vitest";
import { cameraPath, cameraPathDistance, LANDING_SHOTS, sampleCameraPath } from "./landing-shots.ts";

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
  assert.ok(cameraPathDistance(path) >= Math.hypot(100, 40, 100));
});

test("every landing shot travels a real world distance and declares valid keyframes", () => {
  assert.ok(LANDING_SHOTS.length === 9);
  for (const shot of LANDING_SHOTS) {
    assert.equal(shot.kind, "video", `${shot.id} must be a video clip`);
    assert.ok(shot.keyframes.length >= 2, `${shot.id} must have >= 2 keyframes`);
    assert.ok(shot.speed >= 1 && shot.speed <= 3, `${shot.id} speed ${shot.speed}x`);
    const sample = cameraPath(shot.keyframes);
    if (shot.lockedCamera) {
      assert.deepEqual(sample(0), sample(0.5));
      assert.deepEqual(sample(0), sample(1));
    } else {
      const count = Math.round(shot.durationSec * shot.fps) - 1;
      const steps = Array.from({ length: count }, (_, i) => {
        const [x, y, z] = sample(i / count).anchor;
        const [nx, ny, nz] = sample((i + 1) / count).anchor;
        return Math.hypot(nx - x, ny - y, nz - z);
      });
      const average = steps.reduce((sum, step) => sum + step, 0) / count;
      assert.ok(steps.every(step => Math.abs(step / average - 1) < 0.02), `${shot.id} speed wavers`);
    }
    const travel = cameraPathDistance(shot.keyframes);
    assert.ok(travel >= shot.minWorldTravel, `${shot.id} travels ${travel.toFixed(1)} < ${shot.minWorldTravel}`);
  }
});
