import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "vitest";
import {
  assertValidLandingShots,
  cameraPath,
  cameraPathDistance,
  DEFAULT_DISSOLVE_MS,
  easedTravel,
  formatLandingShotTable,
  LANDING_REEL_ORDER,
  LANDING_SHOTS,
  LANDING_SLIDES,
  MIN_PLAYBACK_TAIL_MS,
  orderLandingShots,
  resolveLandingTiming,
  sampleCameraPath,
  selectLandingShots,
  validateLandingShots,
  type LandingShot,
} from "./landing-shots.ts";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

test("sampleCameraPath interpolates smoothly between endpoints and rises in 3D", () => {
  const pathPoints = [
    { t: 0, anchor: [0, 8, 0] as const, yaw: 0, tilt: 0.32, zoom: 12 },
    { t: 0.5, anchor: [50, 28, 50] as const, yaw: 0.4, tilt: 0.28, zoom: 10 },
    { t: 1, anchor: [100, 48, 100] as const, yaw: 0.8, tilt: 0.24, zoom: 16 },
  ];
  const start = sampleCameraPath(pathPoints, 0);
  const mid = sampleCameraPath(pathPoints, 0.5);
  const end = sampleCameraPath(pathPoints, 1);

  assert.deepEqual(start.anchor, [0, 8, 0]);
  assert.deepEqual(end.anchor, [100, 48, 100]);
  assert.ok(mid.anchor[0] > 40 && mid.anchor[0] < 60);
  assert.ok(mid.anchor[1] > 20 && mid.anchor[1] < 36);
  assert.ok(Math.abs(mid.zoom - 10) < 0.01);
  assert.ok(cameraPathDistance(pathPoints) >= Math.hypot(100, 40, 100) - 1e-9);
});

test("eased travel starts and ends moving, peaks mid-shot and never jerks", () => {
  const speed = (t: number): number => (easedTravel(t + 1e-4) - easedTravel(t - 1e-4)) / 2e-4;
  assert.equal(easedTravel(0), 0);
  assert.ok(Math.abs(easedTravel(1) - 1) < 1e-12);
  assert.ok(speed(0.001) > 0.2 && speed(0.999) > 0.2, "the camera never stands still at a cut");
  assert.ok(speed(0.5) > 1.5 * speed(0.02), "the move eases out of the cut and into the dissolve");
  for (let t = 0.01; t < 0.99; t += 0.01) assert.ok(Math.abs(speed(t + 0.01) - speed(t)) < 0.05, `speed jumps at ${t}`);
});

test("canonical 12 landing shots pass all sequence, timing, keyframe and traffic rules", () => {
  assert.equal(LANDING_SHOTS.length, 12);
  assert.deepEqual(validateLandingShots(LANDING_SHOTS), []);
  assert.doesNotThrow(() => assertValidLandingShots(LANDING_SHOTS));

  assert.deepEqual(
    LANDING_SHOTS.map((shot) => shot.id),
    [
      "amsterdam-canals",
      "paris-eiffel",
      "berlin-friedrichstrasse-platform",
      "tokyo-marunouchi",
      "new-york-midtown",
      "berlin-alexanderplatz",
      "berlin-reichstag",
      "berlin-tv-tower",
      "berlin-alexanderplatz-crossing",
      "athens-acropolis",
      "rome-forum",
      "florence-ponte-vecchio",
    ],
  );
  assert.deepEqual(LANDING_SLIDES.map((s) => s.id), LANDING_REEL_ORDER);
  assert.ok(
    LANDING_SHOTS.findIndex((s) => s.id === "berlin-friedrichstrasse-platform") <= 3,
    "S-Bahn train scene must surface by the third or fourth slide",
  );
  let aerialRun = 0;
  for (const shot of LANDING_SHOTS) {
    aerialRun = shot.shotType === "aerial" ? aerialRun + 1 : 0;
    assert.ok(aerialRun <= 3, `Too many consecutive aerial shots at ${shot.id} (${aerialRun})`);
  }

  for (const shot of LANDING_SHOTS) {
    assert.equal(shot.kind, "video", `${shot.id} must be a video clip`);
    assert.equal(shot.dissolveMs, DEFAULT_DISSOLVE_MS);
    const timing = resolveLandingTiming(shot);
    assert.ok(
      timing.holdMs + timing.dissolveMs + MIN_PLAYBACK_TAIL_MS <= timing.durationMs,
      `${shot.id} must keep at least ${MIN_PLAYBACK_TAIL_MS}ms playback tail`,
    );
    const sample = cameraPath(shot.keyframes);
    if (shot.lockedCamera) {
      assert.deepEqual(sample(0), sample(0.5));
      assert.deepEqual(sample(0), sample(1));
    }
  }
});

test("validateLandingShots rejects bad timing, duplicate IDs, bad clock, bad weather and bad keyframes", () => {
  const base = LANDING_SHOTS[0]!;
  const clone = (patch: Partial<LandingShot>): LandingShot => ({ ...base, ...patch });

  assert.ok(validateLandingShots([]).some((e) => e.includes("must not be empty")));
  assert.ok(validateLandingShots([base, base]).some((e) => e.includes("duplicate shot id")));
  assert.ok(validateLandingShots([clone({ id: "Bad_ID" })]).some((e) => e.includes("kebab-case")));
  assert.ok(validateLandingShots([clone({ targetTime: "25:99" })]).some((e) => e.includes("HH:MM")));
  assert.ok(validateLandingShots([clone({ weather: { ...base.weather, day: 400 } })]).some((e) => e.includes("weather.day")));
  assert.ok(validateLandingShots([clone({ holdMs: 8_600, dissolveMs: 1_600 })]).some((e) => e.includes("tail")));
  assert.ok(validateLandingShots([clone({ dissolveMs: -100 })]).some((e) => e.includes("dissolveMs")));
  assert.ok(validateLandingShots([clone({ portraitFocusX: -1 })]).some((e) => e.includes("portraitFocusX")));
  assert.ok(validateLandingShots([clone({ portraitFocusX: 101 })]).some((e) => e.includes("portraitFocusX")));
  assert.ok(validateLandingShots([clone({ portraitFocusX: Number.NaN })]).some((e) => e.includes("portraitFocusX")));
  assert.ok(
    validateLandingShots([clone({ keyframes: [{ t: 0.1, anchor: [0, 5, 0], yaw: 0, tilt: 0.3, zoom: 10 }, { t: 1, anchor: [300, 5, 0], yaw: 0, tilt: 0.3, zoom: 10 }] })])
      .some((e) => e.includes("t = 0")),
  );
  assert.ok(
    validateLandingShots([clone({ lockedCamera: true, minWorldTravel: 0 })])
      .some((e) => e.includes("differs from keyframe 0")),
  );
});

test("orderLandingShots guards against duplicates, unknown IDs and omitted shots", () => {
  assert.throws(() => orderLandingShots(LANDING_SHOTS, [...LANDING_REEL_ORDER.slice(0, 11), LANDING_REEL_ORDER[0]!]), /Duplicate shot id/);
  assert.throws(() => orderLandingShots(LANDING_SHOTS, [...LANDING_REEL_ORDER.slice(0, 11), "unknown-city"]), /Unknown shot id/);
  assert.throws(() => orderLandingShots(LANDING_SHOTS, LANDING_REEL_ORDER.slice(0, 11)), /Omitted shot/);
});

test("selectLandingShots preserves canonical order and fails on typos including mixed names", () => {
  assert.equal(selectLandingShots(LANDING_SHOTS, null).length, LANDING_SHOTS.length);
  const picked = selectLandingShots(LANDING_SHOTS, ["rome-forum", "amsterdam-canals", "rome-forum"]);
  assert.deepEqual(picked.map((s) => s.id), ["amsterdam-canals", "rome-forum"]);

  assert.throws(() => selectLandingShots(LANDING_SHOTS, []), /Empty --shot selection/);
  assert.throws(() => selectLandingShots(LANDING_SHOTS, ["paris-eifel"]), /Unknown landing shot\(s\): paris-eifel/);
  assert.throws(
    () => selectLandingShots(LANDING_SHOTS, ["amsterdam-canals", "paris-eifel", "berlin-typo"]),
    /Unknown landing shot\(s\): paris-eifel, berlin-typo/,
  );
});

test("formatLandingShotTable lists every shot with coordinates and fade timing", () => {
  const table = formatLandingShotTable(LANDING_SHOTS);
  assert.match(table, /amsterdam-canals/);
  assert.match(table, /8000ms/);
  assert.match(table, /1600ms/);
  assert.match(table, /berlin-alexanderplatz-crossing/);
});

test("website landing-slides and index.astro consume the shared shot list and transition contract", async () => {
  const siteSlidesSource = await readFile(path.join(repoRoot, "website/src/data/landing-slides.ts"), "utf8");
  assert.match(siteSlidesSource, /from "@noopolis\/builder\/landing-shots"/);
  assert.match(siteSlidesSource, /assertValidLandingShots\(LANDING_SHOTS\)/);
  assert.equal(LANDING_SLIDES.length, LANDING_SHOTS.length);

  const indexAstro = await readFile(path.join(repoRoot, "website/src/pages/index.astro"), "utf8");
  assert.match(indexAstro, /data-hold-ms=\{slide\.holdMs\}/);
  assert.match(indexAstro, /data-dissolve-ms=\{slide\.dissolveMs\}/);
  assert.match(indexAstro, /--slide-focus-x:\s*\$\{slide\.portraitFocusX\}%/);
  assert.match(indexAstro, /href="https:\/\/github\.com\/noopolis\/noopolis"/);

  const landingCss = await readFile(path.join(repoRoot, "website/src/styles/landing.css"), "utf8");
  assert.match(landingCss, /@media \(orientation: portrait\)[\s\S]*\.slide img,\s*\.slide video\s*\{\s*object-position:\s*var\(--slide-focus-x,\s*50%\)\s*50%;\s*\}/);

  const byId = new Map(LANDING_SLIDES.map((s) => [s.id, s]));
  assert.equal(byId.get("tokyo-marunouchi")?.portraitFocusX, 30);
  assert.equal(byId.get("new-york-midtown")?.portraitFocusX, 38);
  assert.equal(byId.get("amsterdam-canals")?.portraitFocusX, undefined);
});
