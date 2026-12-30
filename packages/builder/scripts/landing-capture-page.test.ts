import assert from "node:assert/strict";
import { test } from "vitest";
import { bodyLookResolver, sceneLayout } from "@noopolis/model";
import { loadStreetData, streetSceneModel } from "../src/worlds/contract/index.ts";
import { cityCamera } from "../src/worlds/manifest.ts";
import { captureWorldUrl } from "./capture-helpers.ts";
import { captureZoomScale, landingShotUrl, scaleCaptureZoom, societyForCity } from "./landing-capture-page.ts";
import { LANDING_SHOTS, sampleCameraPath } from "./landing-shots.ts";

test("captureZoomScale restores full-map camera scale for cities with an urban-core opening frame", async () => {
  const seen = new Set<string>();
  for (const shot of LANDING_SHOTS) {
    if (seen.has(shot.city)) continue;
    seen.add(shot.city);
    const project = societyForCity(shot.city, shot);
    const ratio = await captureZoomScale(project, 1920, 1080);
    await loadStreetData(project);
    const builder = streetSceneModel(sceneLayout(project));
    assert.ok(builder, `street scene builder missing for ${shot.city}`);
    const scene = builder(project, false, false);
    const pose = sampleCameraPath(shot.keyframes, 0);
    const expected = cityCamera(scene.bounds, scene.height, { yaw: pose.yaw, tilt: pose.tilt, zoom: pose.zoom, orbitPan: { x: 0, y: 0 } }, 1920, 1080, false, pose.anchor);
    const actual = cityCamera(scene.frame ?? scene.bounds, scene.height, { yaw: pose.yaw, tilt: pose.tilt, zoom: scaleCaptureZoom(pose.zoom, ratio), orbitPan: { x: 0, y: 0 } }, 1920, 1080, false, pose.anchor);
    assert.ok(Math.abs(actual.scale - expected.scale) < 1e-9, `${shot.city} scale mismatch: ${actual.scale} vs ${expected.scale}`);
    assert.ok(Math.abs(actual.ox - expected.ox) < 1e-6, `${shot.city} ox mismatch`);
    assert.ok(Math.abs(actual.oy - expected.oy) < 1e-6, `${shot.city} oy mismatch`);
  }
});

test("scaleCaptureZoom leaves perspective captureFov shots untouched", () => {
  assert.equal(scaleCaptureZoom(65, 0.19, 49), 65);
  assert.ok(Math.abs(scaleCaptureZoom(17, 0.21, undefined) - 3.57) < 1e-9);
});

test("societyForCity applies capture-only human bodyLooks without mutating the city preset", () => {
  const baseShot = LANDING_SHOTS.find((shot) => shot.id === "berlin-friedrichstrasse-platform");
  assert.ok(baseShot);
  assert.deepEqual(baseShot.bodyLooks?.mix, [{ look: "people", share: 1 }]);
  const project = societyForCity("berlin", baseShot);
  const resolve = bodyLookResolver(project);
  assert.ok(resolve, "human-only bodyLooks must produce a body look resolver");
  assert.deepEqual(project.bodyLooks?.mix, [{ look: "people", share: 1 }]);
  for (const person of project.people) {
    assert.equal(resolve(person.id), "person", `named resident ${person.id} must resolve to person`);
  }
  for (const crowdId of ["line-s7/1.on.2", "line-s7/1.seat.0", "crowd/walker/17"]) {
    assert.equal(resolve(crowdId), "person", `anonymous actor ${crowdId} must resolve to person`);
  }
  const { bodyLooks: configured, ...defaultShot } = baseShot;
  assert.deepEqual(configured, { mix: [{ look: "people", share: 1 }] });
  const untouched = societyForCity("berlin", defaultShot);
  assert.equal(untouched.bodyLooks, undefined, "unconfigured shot keeps default city bodyLooks");
  assert.equal(bodyLookResolver(untouched), undefined, "unconfigured shot keeps default resolver");
});

test("landing and capture URLs name look=current explicitly when none is supplied", () => {
  const landing = new URL(landingShotUrl("http://127.0.0.1:4173/", "society-berlin"));
  assert.equal(landing.searchParams.get("look"), "current");
  assert.equal(landing.searchParams.get("capture"), "landing");
  const film = new URL(captureWorldUrl("http://127.0.0.1:4173/", "society-berlin", { capture: "landing" }));
  assert.equal(film.searchParams.get("look"), "current");
  const custom = new URL(captureWorldUrl("http://127.0.0.1:4173/", "society-berlin", { look: "detailed" }));
  assert.equal(custom.searchParams.get("look"), "detailed");
});
