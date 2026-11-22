import assert from "node:assert/strict";
import test from "node:test";
import { dragOrbit, projectOrbit } from "./orbit-camera.js";

test("a foreground point follows the vertical drag on screen", () => {
  const point = { x: 0, y: 0, z: 100 }, start = { yaw: 0, tilt: 0.28 }, camera = { ...start };
  const screenY = () => projectOrbit(point, camera.yaw, camera.tilt).y;
  const initial = screenY();
  dragOrbit(camera, start, 0, -21);
  assert.ok(screenY() < initial);
  assert.equal(camera.yaw, start.yaw);
  dragOrbit(camera, start, 0, 21);
  assert.ok(screenY() > initial);
  dragOrbit(camera, start, 0, 0);
  assert.equal(screenY(), initial);
});

test("vertical orbit stops at both limits while horizontal motion stays independent", () => {
  const start = { yaw: -0.56, tilt: 0.28 }, camera = { ...start };
  dragOrbit(camera, start, 24, -2000);
  assert.equal(camera.tilt, -0.85);
  assert.equal(camera.yaw, start.yaw + 24 * 0.009);
  dragOrbit(camera, start, 0, 2000);
  assert.equal(camera.tilt, 1);
  assert.equal(camera.yaw, start.yaw);
});
