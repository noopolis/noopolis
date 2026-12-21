import assert from "node:assert/strict";
import { test } from "vitest";
import { Vector3 } from "three";
import { eyeCamera, screenToPlane } from "../layout/index.ts";
import { AxisCamera, towardViewer, type AxisView, type Vec3 } from "./axis-camera.ts";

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

test("a drawing shifted toward the viewer lands on the same pixel and wins the depth test over what it lies on", () => {
  // The whole Amsterdam map's reach, the widest depth range a street scene draws with.
  const reach = 1760, lift = 0.02, steps = 2 ** 24;
  for (const [yaw, tilt] of [[0.78, 0.62], [-1.3, 0.14], [2.4, 1]] as const) {
    const v = view(yaw, tilt), camera = new AxisCamera(), shift = towardViewer(v, lift);
    camera.set(v, reach);
    // A contour on a wall or the ground far out on the map, where float rounding is coarsest.
    for (const p of [[812.4, 0.3, -640.2], [-15.5, 12.8, 9.1], [-830, 31, 705]] satisfies Vec3[]) {
      const moved = new Vector3(...p).applyMatrix4(shift), at = camera.toScreen(...p), to = camera.toScreen(moved.x, moved.y, moved.z);
      assert.ok(Math.abs(at.x - to.x) < 1e-6 && Math.abs(at.y - to.y) < 1e-6, JSON.stringify({ p, at, to }));
      // Nearer by many steps of a 24-bit depth buffer (clip depth spans 2 over the buffer's range).
      const gained = (camera.depth(...p) - camera.depth(moved.x, moved.y, moved.z)) / (2 / steps);
      assert.ok(gained > 50, JSON.stringify({ p, gained }));
    }
  }
});


test("the eye camera matches WebGL and places nearer bodies larger on screen", () => {
  const view = eyeCamera([15, 2, 20], 0, 0, 55, 1024, 700), camera = new AxisCamera();
  camera.set(view, 1000);
  const close: Vec3 = [16, 0, 16], far: Vec3 = [16, 0, 12];
  for (const point of [close, far]) {
    const expected = view.project(point), actual = camera.toScreen(...point);
    assert.ok(Math.abs(actual.x - expected.x) < 1e-6);
    assert.ok(Math.abs(actual.y - expected.y) < 1e-6);
    const ground = screenToPlane(view, actual.x, actual.y);
    assert.ok(Math.hypot(ground[0] - point[0], ground[2] - point[2]) < 1e-6);
  }
  assert.ok(view.project(close).x > view.project(far).x);
  assert.ok(camera.depth(...close) < camera.depth(...far));
  assert.equal(view.project([15, 2, 21]).depth, -Infinity);
});

test("a shallow pan keeps the regional ground registered with the city", () => {
  const v = { ...view(.73, .14), ox: -890, oy: 530, scale: 2 };
  const city = new AxisCamera(), region = new AxisCamera();
  city.set(v, 1200);
  region.setHorizon(v, 106000);
  for (const point of [[467, 10, 430], [-397, 0, -264], [322, 85, 310]] as const) {
    const [x, y, z] = point;
    assert.deepEqual(region.toScreen(x, y, z), city.toScreen(x, y, z));
  }
});
