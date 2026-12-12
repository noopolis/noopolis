import assert from "node:assert/strict";
import { test } from "vitest";
import { cityHome, homeOrbit, isometric, projectOrbit } from "@noopolis/model";
import { sceneCamera, screenToPlane } from "../../../shared/layout/index.ts";
import { pivotForOrbit, pivotStreetCenter } from "./street-pivot.ts";
import type { StreetUi } from "./street-view-types.ts";
import { OrbitCamera, orbitFloorPivot, panForOrbitPivot } from "../../../shared/three/index.ts";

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

test("orbiting after panning far from world origin keeps the screen-center ground point fixed", () => {
  const bounds = [-80, 80, -80, 80] as const;
  const w = 1280, h = 800;
  const ui: StreetUi = {
    focus: "soc-1",
    selected: null,
    yaw: cityHome.yaw,
    tilt: cityHome.tilt,
    zoom: 2.2,
    orbitPan: { x: 420, y: -260 },
    cityAnchor: null,
    cityTarget: null,
    cityFloorPlace: null,
    cityFloor: 0,
    cityPlan: false,
  };
  const before = sceneCamera(bounds, 12, ui, w, h, false, ui.cityAnchor);
  const groundCenter = screenToPlane(before, w / 2, h / 2, 0);
  // Confirm the panned center is far from world origin (0, 0, 0) and projects to exact screen center.
  assert.ok(Math.hypot(groundCenter[0], groundCenter[2]) > 20);
  const beforeScreen = before.project(groundCenter);
  assert.ok(Math.abs(beforeScreen.x - w / 2) < 1e-6);
  assert.ok(Math.abs(beforeScreen.y - h / 2) < 1e-6);

  // Rebase pivot on orbit start, then rotate yaw and tilt widely.
  pivotStreetCenter(before, ui, 0);
  for (const [yaw, tilt] of [[0.4, 0.3], [1.9, 0.9], [-2.1, 0.2], [cityHome.yaw + Math.PI, 0.75]] as const) {
    ui.yaw = yaw;
    ui.tilt = tilt;
    const after = sceneCamera(bounds, 12, ui, w, h, false, ui.cityAnchor);
    const afterScreen = after.project(groundCenter);
    assert.ok(Math.abs(afterScreen.x - w / 2) < 1e-6 && Math.abs(afterScreen.y - h / 2) < 1e-6,
      JSON.stringify({ yaw, tilt, afterScreen }));
  }
});

test("orbiting inside an upper building floor pivots around that floor elevation y", () => {
  const bounds = [-60, 60, -60, 60] as const;
  const w = 1000, h = 700, floorY = 6.4;
  const ui: StreetUi = {
    focus: "bldg-1",
    selected: null,
    yaw: -0.5,
    tilt: 0.6,
    zoom: 3.1,
    orbitPan: { x: -185, y: 120 },
    cityAnchor: [10, 0, -15],
    cityTarget: "bldg-1",
    cityFloorPlace: "bldg-1",
    cityFloor: 2,
    cityPlan: false,
  };
  const before = sceneCamera(bounds, 10, ui, w, h, false, ui.cityAnchor);
  const floorCenter = pivotStreetCenter(before, ui, floorY);
  assert.equal(floorCenter[1], floorY);

  ui.yaw += 1.25;
  ui.tilt = 0.88;
  const after = sceneCamera(bounds, 10, ui, w, h, false, ui.cityAnchor);
  const floorScreen = after.project(floorCenter);
  assert.ok(Math.abs(floorScreen.x - w / 2) < 1e-6);
  assert.ok(Math.abs(floorScreen.y - h / 2) < 1e-6);
});

test("OrbitCamera floor pivot helper keeps panned floor center fixed during orbit", () => {
  const view = { width: 1024, height: 700, scale: 2.4, pan: { x: 210, y: -135 } };
  for (const pose of [homeOrbit, isometric]) {
    const pivot = orbitFloorPivot(pose, view.scale, view.pan);
    assert.ok(pivot);
    const before = new OrbitCamera();
    before.set(pose, view);
    const beforePx = before.toScreen(pivot.x, pivot.y, pivot.z);
    assert.ok(Math.abs(beforePx.x - view.width / 2) < 1e-5);
    assert.ok(Math.abs(beforePx.y - view.height / 2) < 1e-5);

    const nextPose = { ...pose, yaw: pose.yaw + 0.9, tilt: Math.min(0.95, pose.tilt + 0.2) };
    const nextPan = panForOrbitPivot(pivot, nextPose, view.scale);
    assert.ok(nextPan);
    const after = new OrbitCamera();
    after.set(nextPose, { ...view, pan: nextPan });
    const afterPx = after.toScreen(pivot.x, pivot.y, pivot.z);
    assert.ok(Math.abs(afterPx.x - view.width / 2) < 1e-5);
    assert.ok(Math.abs(afterPx.y - view.height / 2) < 1e-5);
  }
});

test("an open place stays fixed through a turn when the selection still names the city", () => {
  const ui: StreetUi = { focus: "church", selected: "city", yaw: .6, tilt: .6, zoom: 1.45, orbitPan: { x: 22, y: -12 } };
  const floor = [143, .35, -58], frame = [147, 11, -58];
  const view = () => sceneCamera([120, 174, -84, -32], 20, ui, 1080, 720, false, ui.cityAnchor ?? frame);
  const before = view().project(floor);
  const sources = { agentAt: () => undefined, placeAt: () => undefined, focus: floor };
  pivotForOrbit(view(), ui, .35, sources);
  ui.yaw += 1.5;
  ui.tilt = .14;
  const after = view().project(floor);
  assert.ok(Math.hypot(after.x - before.x, after.y - before.y) < 1e-6);
});
