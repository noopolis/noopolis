// Rebasing the camera in place preserves the exact screen projection across scope switches (deselect, pan-away, and
// adjacent-building pick) with zero jump, and off-screen detection identifies when a user panned far from selection.
import assert from "node:assert/strict";
import { test } from "vitest";
import { sceneCamera, type Bounds4 } from "../../../shared/layout/index.ts";
import type { StreetBuilding } from "../layout/street-scene.ts";
import { buildingFarFromView, pointFarFromView, rebaseCameraInPlace } from "./street-explore-camera.ts";
import type { StreetUi } from "./street-view-types.ts";

const W = 1200, H = 800;

test("rebaseCameraInPlace preserves exact screen projection and scale when switching scope bounds", () => {
  const houseBounds: Bounds4 = [-12, 12, -10, 10];
  const cityBounds: Bounds4 = [-300, 300, -250, 250];
  const ui: StreetUi = { focus: "house-a", selected: "house-a", yaw: 0.72, tilt: 0.58, zoom: 1.35, orbitPan: { x: 180, y: -95 }, cityAnchor: null };
  const before = sceneCamera(houseBounds, 8, ui, W, H, false, ui.cityAnchor);
  const samplePoint = [25, 0, -14] as const;
  const beforePx = before.project(samplePoint);

  const center = rebaseCameraInPlace(before, ui, 0, (anchor) => sceneCamera(cityBounds, 12, { ...ui, zoom: 1, orbitPan: { x: 0, y: 0 } }, W, H, false, anchor).fit);
  const after = sceneCamera(cityBounds, 12, ui, W, H, false, ui.cityAnchor);
  const afterPx = after.project(samplePoint);
  const centerPx = after.project(center);

  assert.ok(Math.abs(after.scale - before.scale) < 1e-6, "scale is preserved");
  assert.ok(Math.hypot(afterPx.x - beforePx.x, afterPx.y - beforePx.y) < 1e-4, "world pixels do not jump");
  assert.ok(Math.hypot(centerPx.x - W / 2, centerPx.y - H / 2) < 1e-4, "new orbit anchor sits at screen center");
  // Orbiting around the rebased anchor keeps the screen center stationary with no jump.
  ui.yaw += 0.8;
  const orbited = sceneCamera(cityBounds, 12, ui, W, H, false, ui.cityAnchor);
  const orbitedCenter = orbited.project(center);
  assert.ok(Math.hypot(orbitedCenter.x - W / 2, orbitedCenter.y - H / 2) < 1e-4, "orbit turns smoothly around screen center");
});

test("buildingFarFromView and pointFarFromView detect panning far away from selection", () => {
  const ui: StreetUi = { focus: "city", selected: "house-a", yaw: 0.68, tilt: 0.64, zoom: 2.5, orbitPan: { x: 0, y: 0 }, cityAnchor: [0, 0, 0] };
  const building = { x: 0, z: 0, shell: { width: 10, depth: 8, base: 0.3, height: 6 } } as unknown as StreetBuilding;
  const nearCam = sceneCamera([-120, 120, -100, 100], 12, ui, W, H, false, ui.cityAnchor);
  assert.equal(buildingFarFromView(nearCam, building), false);
  assert.equal(pointFarFromView(nearCam, [0, 0, 0]), false);

  const farUi: StreetUi = { ...ui, orbitPan: { x: 1400, y: 0 } };
  const farCam = sceneCamera([-120, 120, -100, 100], 12, farUi, W, H, false, farUi.cityAnchor);
  assert.equal(buildingFarFromView(farCam, building), true);
  assert.equal(pointFarFromView(farCam, [0, 0, 0]), true);
});
