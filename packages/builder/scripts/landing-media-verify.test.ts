import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { copyFile, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { test } from "vitest";
import { LANDING_SHOTS } from "./landing-shots.ts";
import {
  analyzeTrafficTrace,
  checkPictureSequence,
  checkPosterMedia,
  checkVideoEncoding,
  checkVideoPairParity,
  decodeGrayFrames,
  needsTrafficTrace,
} from "./landing-media-verify.ts";
import type { TrafficFrame } from "./landing-traffic-capture.ts";

const exec = promisify(execFile);
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const checkScript = path.join(repoRoot, "packages/builder/scripts/check-landing-media.ts");
const goodMedia = path.join(repoRoot, "website/public/landing");

async function runChecker(args: readonly string[]): Promise<{ exit: number; stdout: string; stderr: string }> {
  try {
    const { stdout, stderr } = await exec(process.execPath, ["--conditions=noopolis-source", checkScript, ...args]);
    return { exit: 0, stdout, stderr };
  } catch (error) {
    const err = error as { code?: number; stdout?: string; stderr?: string };
    return { exit: typeof err.code === "number" ? err.code : 1, stdout: err.stdout ?? "", stderr: err.stderr ?? "" };
  }
}

test("every landing clip used on the website passes encoding, picture, pair parity and poster checks", { timeout: 60000 }, async () => {
  const failures: string[] = [];
  const check = (ok: boolean, source: string, reason: string): void => {
    if (!ok) failures.push(`${source}: ${reason}`);
  };
  for (const shot of LANDING_SHOTS) {
    const file = (ext: string) => path.join(goodMedia, `${shot.id}.${ext}`);
    const expectedFrames = Math.round(shot.durationSec * shot.fps);
    await Promise.all([
      checkVideoEncoding(file("webm"), shot, check),
      checkVideoEncoding(file("mp4"), shot, check),
    ]);
    const [webmFrames, mp4Frames] = await Promise.all([
      decodeGrayFrames(file("webm"), expectedFrames),
      decodeGrayFrames(file("mp4"), expectedFrames),
    ]);
    checkPictureSequence(webmFrames, shot, check);
    checkVideoPairParity(webmFrames, mp4Frames, shot.id, check);
    const frame0 = webmFrames[0];
    assert.ok(frame0, `${shot.id}: decoded zero frames from webm clip`);
    await Promise.all([
      checkPosterMedia(file("avif"), "avif", frame0, check),
      checkPosterMedia(file("webp"), "webp", frame0, check),
    ]);
  }
  assert.deepEqual(failures, [], `Landing media failures:\n${failures.join("\n")}`);
});

test("check-landing-media passes good current flyover footage and rejects mismatched clips and corrupt posters", { timeout: 30000 }, async (t) => {
  const scratch = await mkdtemp(path.join(os.tmpdir(), "noopolis-check-media-"));
  t.onTestFinished(async () => {
    await rm(scratch, { recursive: true, force: true });
  });

  // Control: good current flyover clips + posters pass.
  const good = await runChecker(["--shot=paris-eiffel,amsterdam-canals", `--media=${goodMedia}`, `--scratch=${scratch}`]);
  assert.equal(good.exit, 0, `Expected good footage to pass, stderr: ${good.stderr}`);
  assert.match(good.stdout, /paris-eiffel:.*posters .*pair diff /);

  // Reject Paris WebM beside Amsterdam MP4 even with valid Paris posters.
  const mismatchedPair = await mkdtemp(path.join(scratch, "pair-"));
  await copyFile(path.join(goodMedia, "paris-eiffel.webm"), path.join(mismatchedPair, "paris-eiffel.webm"));
  await copyFile(path.join(goodMedia, "amsterdam-canals.mp4"), path.join(mismatchedPair, "paris-eiffel.mp4"));
  await copyFile(path.join(goodMedia, "paris-eiffel.avif"), path.join(mismatchedPair, "paris-eiffel.avif"));
  await copyFile(path.join(goodMedia, "paris-eiffel.webp"), path.join(mismatchedPair, "paris-eiffel.webp"));
  const badPair = await runChecker(["--shot=paris-eiffel", `--media=${mismatchedPair}`, `--scratch=${scratch}`]);
  assert.notEqual(badPair.exit, 0);
  assert.match(badPair.stderr, /WebM and MP4 frames diverge/);

  // Reject 4-byte corrupt AVIF and WebP posters beside valid videos.
  const corruptPosters = await mkdtemp(path.join(scratch, "posters-"));
  await copyFile(path.join(goodMedia, "paris-eiffel.webm"), path.join(corruptPosters, "paris-eiffel.webm"));
  await copyFile(path.join(goodMedia, "paris-eiffel.mp4"), path.join(corruptPosters, "paris-eiffel.mp4"));
  await writeFile(path.join(corruptPosters, "paris-eiffel.avif"), "XXXX");
  await writeFile(path.join(corruptPosters, "paris-eiffel.webp"), "YYYY");
  const badPosters = await runChecker(["--shot=paris-eiffel", `--media=${corruptPosters}`, `--scratch=${scratch}`]);
  assert.notEqual(badPosters.exit, 0);
  assert.match(badPosters.stderr, /undecodable avif poster/);
  assert.match(badPosters.stderr, /ffmpeg failed to decode webp poster pixels|undecodable webp poster/);

  // Reject valid Amsterdam posters placed beside Paris videos.
  const wrongCityPosters = await mkdtemp(path.join(scratch, "wrong-city-"));
  await copyFile(path.join(goodMedia, "paris-eiffel.webm"), path.join(wrongCityPosters, "paris-eiffel.webm"));
  await copyFile(path.join(goodMedia, "paris-eiffel.mp4"), path.join(wrongCityPosters, "paris-eiffel.mp4"));
  await copyFile(path.join(goodMedia, "amsterdam-canals.avif"), path.join(wrongCityPosters, "paris-eiffel.avif"));
  await copyFile(path.join(goodMedia, "amsterdam-canals.webp"), path.join(wrongCityPosters, "paris-eiffel.webp"));
  const wrongPosters = await runChecker(["--shot=paris-eiffel", `--media=${wrongCityPosters}`, `--scratch=${scratch}`]);
  assert.notEqual(wrongPosters.exit, 0);
  assert.match(wrongPosters.stderr, /poster differs from clip frame 0/);
});

test("check-landing-media requires traffic trace for berlin-alexanderplatz and uses world travel for moving cameras", { timeout: 30000 }, async (t) => {
  const scratch = await mkdtemp(path.join(os.tmpdir(), "noopolis-check-traffic-"));
  t.onTestFinished(async () => {
    await rm(scratch, { recursive: true, force: true });
  });

  const alex = LANDING_SHOTS.find((s) => s.id === "berlin-alexanderplatz")!;
  const paris = LANDING_SHOTS.find((s) => s.id === "paris-eiffel")!;
  assert.equal(needsTrafficTrace(alex), true);
  assert.equal(needsTrafficTrace(paris), false);

  // Missing traffic trace for berlin-alexanderplatz must fail.
  const missingTrace = await runChecker(["--shot=berlin-alexanderplatz", `--media=${goodMedia}`, `--scratch=${scratch}`]);
  assert.notEqual(missingTrace.exit, 0);
  assert.match(missingTrace.stderr, /missing required traffic trace.*expectIntersectionTraffic/);

  // Moving-camera traffic analysis must reject stationary world vehicles even if screen coordinates pan > 60px.
  const totalFrames = Math.round(alex.durationSec * alex.fps);
  const stationaryWorldFrames: TrafficFrame[] = Array.from({ length: totalFrames }, (_, frame) => ({
    frame,
    items: [
      { id: "tram-1", mode: "tram", x: 100 + frame * 2, y: 200, depth: 5, at: [10, 0, 10], stopped: false },
      { id: "car-1", mode: "drive", x: 200 + frame * 2, y: 220, depth: 5, at: [20, 0, 10], stopped: false },
      { id: "bus-1", mode: "bus", x: 300 + frame * 2, y: 240, depth: 5, at: [30, 0, 10], stopped: false },
    ],
    ...(frame === 0
      ? { visible: [{ id: "tram-1", ratio: 0.03, stopped: false }, { id: "car-1", ratio: 0.02, stopped: false }] }
      : {}),
  }));
  const stationaryErrors: string[] = [];
  analyzeTrafficTrace(stationaryWorldFrames, alex, 0.8, (ok, src, reason) => {
    if (!ok) stationaryErrors.push(`${src}: ${reason}`);
  });
  assert.ok(stationaryErrors.some((msg) => msg.includes("vehicles=0")), `Expected stationary world vehicles to fail, got: ${stationaryErrors.join("; ")}`);

  // Genuinely moving world-space vehicles with aerial-scale coverage pass on moving aerial shots.
  const movingWorldFrames: TrafficFrame[] = Array.from({ length: totalFrames }, (_, frame) => ({
    frame,
    items: [
      { id: "tram-1", mode: "tram", x: 100 + frame * 2, y: 200, depth: 5, at: [10 + frame * 0.2, 0, 10], stopped: false },
      { id: "car-1", mode: "drive", x: 200 + frame * 2, y: 220, depth: 5, at: [20 + frame * 0.2, 0, 10], stopped: false },
      { id: "bus-1", mode: "bus", x: 300 + frame * 2, y: 240, depth: 5, at: [30 + frame * 0.2, 0, 10], stopped: false },
    ],
    ...(frame === 0
      ? { visible: [{ id: "tram-1", ratio: 0.002, stopped: false }, { id: "bus-1", ratio: 0.0014, stopped: false }] }
      : {}),
  }));
  const movingErrors: string[] = [];
  analyzeTrafficTrace(movingWorldFrames, alex, 0.8, (ok, src, reason) => {
    if (!ok) movingErrors.push(`${src}: ${reason}`);
  });
  assert.deepEqual(movingErrors, []);

  // Occluded moving aerial vehicles (zero visible silhouette) must still fail.
  const occludedErrors: string[] = [];
  analyzeTrafficTrace(
    movingWorldFrames.map(({ frame, items }) => ({ frame, items })),
    alex,
    0.8,
    (ok, src, reason) => {
      if (!ok) occludedErrors.push(`${src}: ${reason}`);
    },
  );
  assert.ok(occludedErrors.some((msg) => msg.includes("tram=0.00%")), `Expected occluded aerial vehicles to fail, got: ${occludedErrors.join("; ")}`);

  // Locked street shot must still enforce full street-level thresholds (1.5% tram, 0.8% road) and reject aerial-scale ratios.
  const crossingShot = LANDING_SHOTS.find((s) => s.id === "berlin-alexanderplatz-crossing")!;
  const streetFramesCount = Math.round(crossingShot.durationSec * crossingShot.fps);
  const streetFrames: TrafficFrame[] = Array.from({ length: streetFramesCount }, (_, frame) => ({
    frame,
    items: [
      { id: "tram-1", mode: "tram", x: 100 + frame, y: 200, depth: 5, at: [10 + frame * 0.1, 0, 10], stopped: false },
      { id: "car-1", mode: "drive", x: 200 + frame, y: 220, depth: 5, at: [20 + frame * 0.1, 0, 10], stopped: false },
      { id: "bus-1", mode: "bus", x: 300 + frame, y: 240, depth: 5, at: [30 + frame * 0.1, 0, 10], stopped: false },
    ],
    ...(frame === 0
      ? { visible: [{ id: "tram-1", ratio: 0.002, stopped: false }, { id: "bus-1", ratio: 0.0014, stopped: false }] }
      : {}),
  }));
  const streetErrors: string[] = [];
  analyzeTrafficTrace(streetFrames, crossingShot, 0.8, (ok, src, reason) => {
    if (!ok) streetErrors.push(`${src}: ${reason}`);
  });
  assert.ok(streetErrors.some((msg) => msg.includes("tram >= 1.50%")), `Expected locked street shot to reject aerial-scale coverage, got: ${streetErrors.join("; ")}`);

  // A moving street-level camera (not shotType: "intersection") must also enforce full close-up limits, not aerial limits.
  const movingStreetShot = { ...crossingShot, lockedCamera: false, shotType: "street" as const };
  const movingStreetErrors: string[] = [];
  analyzeTrafficTrace(streetFrames, movingStreetShot, 0.8, (ok, src, reason) => {
    if (!ok) movingStreetErrors.push(`${src}: ${reason}`);
  });
  assert.ok(
    movingStreetErrors.some((msg) => msg.includes("tram >= 1.50%") && msg.includes("road >= 0.80%")),
    `Expected moving street-level shot to enforce close-up limits, got: ${movingStreetErrors.join("; ")}`,
  );
});
