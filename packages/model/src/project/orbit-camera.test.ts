import assert from "node:assert/strict";
import { test } from "vitest";
import { dragOrbit, floorPoint, projectCamera, projectOrbit } from "./orbit-camera.ts";
import type { Point3 } from "./orbit-camera.ts";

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

test("the initial organization view gives all three axes equal scale at every depth", () => {
  const home = projectCamera({ projectType: "organization", teams: [] });
  const project = (p: Point3) => projectOrbit(p, home.yaw, home.tilt, home.orthographic);
  const lengths: number[] = [];
  for (const origin of [{ x: 0, y: 0, z: 0 }, { x: 10, y: 6, z: 80 }]) {
    for (const axis of ["x", "y", "z"] as const) {
      const a = project(origin), b = project({ ...origin, [axis]: origin[axis] + 1 });
      lengths.push(Math.hypot(a.x - b.x, a.y - b.y));
    }
  }
  assert.ok(Math.max(...lengths) - Math.min(...lengths) < 1e-10);
  const p = project(floorPoint(78, -35, home));
  assert.ok(Math.abs(p.x - 78) < 1e-10 && Math.abs(p.y + 35) < 1e-10);
});
