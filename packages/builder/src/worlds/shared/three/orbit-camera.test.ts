import assert from "node:assert/strict";
import { test } from "vitest";
import { homeOrbit, isometric, projectOrbit } from "@noopolis/model";
import { OrbitCamera } from "./orbit-camera.ts";

test("the orbit camera lands every point on the pixel projectOrbit gives, in perspective and isometric", () => {
  const view = { width: 1024, height: 700, scale: 2.7, pan: { x: 31, y: -18 } };
  for (const pose of [homeOrbit, { ...homeOrbit, orthographic: false }, isometric, { yaw: 0.9, tilt: -0.4 }]) {
    const camera = new OrbitCamera();
    camera.set(pose, view);
    for (const point of [{ x: 0, y: 0, z: 0 }, { x: -120, y: 30, z: 64 }, { x: 88, y: 12, z: -150 }, { x: 5, y: -2, z: 184 }]) {
      const p = projectOrbit(point, pose.yaw, pose.tilt, pose.orthographic);
      const expected = { x: view.width / 2 + view.pan.x + p.x * view.scale, y: view.height / 2 + view.pan.y + p.y * view.scale };
      const actual = camera.toScreen(point.x, point.y, point.z);
      assert.ok(Math.abs(actual.x - expected.x) < 1e-6 && Math.abs(actual.y - expected.y) < 1e-6,
        JSON.stringify({ pose, point, actual, expected }));
    }
  }
});

test("nearer points get smaller depth so the depth buffer keeps the front face", () => {
  for (const pose of [homeOrbit, isometric]) {
    const camera = new OrbitCamera();
    camera.set(pose, { width: 800, height: 600, scale: 2, pan: { x: 0, y: 0 } });
    const depth = (x: number, y: number, z: number) => {
      const m = camera.projectionMatrix.elements;
      const clip = [0, 1, 2, 3].map((r) => (m[r] ?? 0) * x + (m[r + 4] ?? 0) * y + (m[r + 8] ?? 0) * z + (m[r + 12] ?? 0));
      return (clip[2] ?? 0) / (clip[3] ?? 1);
    };
    const near = projectOrbit({ x: 0, y: 40, z: 0 }, pose.yaw, pose.tilt, pose.orthographic).z;
    const far = projectOrbit({ x: 0, y: -40, z: 0 }, pose.yaw, pose.tilt, pose.orthographic).z;
    assert.ok(near > far);
    assert.ok(depth(0, 40, 0) < depth(0, -40, 0));
    assert.ok(Math.abs(depth(0, 40, 0)) < 1 && Math.abs(depth(0, -40, 0)) < 1);
  }
});
