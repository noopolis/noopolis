import assert from "node:assert/strict";
import { test } from "vitest";
import { AxisCamera, type AxisView, type Vec3 } from "./axis-camera.ts";

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function view(yaw: number, tilt: number): AxisView {
  const c = Math.cos(yaw), s = Math.sin(yaw), ct = Math.cos(tilt), st = Math.sin(tilt);
  return { right: [c, 0, -s], down: [s * st, -ct, c * st], front: [s * ct, st, c * ct], scale: 37.5, ox: 412, oy: 288, w: 1024, h: 700 };
}

test("the axis camera lands every point on the pixel the axis view projects it to", () => {
  for (const [yaw, tilt] of [[0.78, 0.62], [-1.3, 0.2], [0, Math.PI / 2]] as const) {
    const v = view(yaw, tilt), camera = new AxisCamera();
    camera.set(v, 60);
    for (const p of [[0, 0, 0], [-12, 3, 6.4], [8.8, 1.2, -15], [0.5, -2, 18.4]] satisfies Vec3[]) {
      const expected = { x: v.ox + dot(p, v.right) * v.scale, y: v.oy + dot(p, v.down) * v.scale };
      const actual = camera.toScreen(...p);
      assert.ok(Math.abs(actual.x - expected.x) < 1e-6 && Math.abs(actual.y - expected.y) < 1e-6, JSON.stringify({ p, actual, expected }));
    }
  }
});

test("nearer points get smaller depth and stay inside the clip volume", () => {
  const v = view(0.78, 0.62), camera = new AxisCamera();
  camera.set(v, 40);
  const near: Vec3 = [v.front[0] * 20, v.front[1] * 20, v.front[2] * 20], far: Vec3 = [-near[0], -near[1], -near[2]];
  assert.ok(camera.depth(...near) < camera.depth(...far));
  assert.ok(Math.abs(camera.depth(...near)) < 1 && Math.abs(camera.depth(...far)) < 1);
});
