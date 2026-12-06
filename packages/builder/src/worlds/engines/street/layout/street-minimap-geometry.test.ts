import assert from "node:assert/strict";
import { test } from "vitest";
import { sceneCamera } from "../../../shared/layout/scene-camera.ts";
import { cameraViewQuad, minimapProjection } from "./street-minimap-geometry.ts";

test("minimapProjection round-trips world and canvas coordinates and clamps to city bounds", () => {
  const proj = minimapProjection([-400, 600, -300, 500], 188, 140, 8);
  assert.ok(proj);
  const center = proj.point(100, 100);
  assert.ok(Math.abs(center[0] - 94) < 1e-6);
  assert.ok(Math.abs(center[1] - 70) < 1e-6);

  const [wx, wz] = proj.world(center[0], center[1]);
  assert.ok(Math.abs(wx - 100) < 1e-6);
  assert.ok(Math.abs(wz - 100) < 1e-6);

  assert.deepEqual(proj.clampWorld(-999, 999), [-400, 500]);
  assert.deepEqual(proj.clampWorld(250, -50), [250, -50]);
});

test("cameraViewQuad projects viewport corners onto the ground plane centered on the camera focus", () => {
  const cam = sceneCamera([-200, 200, -200, 200], 10, { yaw: 0, tilt: Math.PI / 2, zoom: 2, orbitPan: { x: 0, y: 0 } }, 800, 600, true, [40, 0, -20]);
  const quad = cameraViewQuad(cam);
  assert.equal(quad.length, 4);
  const avgX = quad.reduce((sum, [x]) => sum + x, 0) / 4;
  const avgZ = quad.reduce((sum, [, z]) => sum + z, 0) / 4;
  assert.ok(Math.abs(avgX - 40) < 1e-4, String(avgX));
  assert.ok(Math.abs(avgZ - -20) < 1e-4, String(avgZ));
  assert.ok(quad[1][0] > quad[0][0], "right corner has greater x than left corner");
  assert.ok(quad[2][1] > quad[1][1], "bottom corner has greater z than top corner");
});
