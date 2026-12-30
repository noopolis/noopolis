import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { copyFile, mkdtemp, open, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { test } from "vitest";
import { LANDING_SHOTS } from "./landing-shots.ts";
import {
  analyzeTrafficTrace,
  checkVideoEncoding,
  needsTrafficTrace,
  runWithConcurrency,
  verifyShotMedia,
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

test("every landing clip used on the website passes encoding, picture, pair parity and poster checks", { timeout: 120000 }, async () => {
  const failures: string[] = [];
  const check = (ok: boolean, source: string, reason: string): void => {
    if (!ok) failures.push(`${source}: ${reason}`);
  };
  await runWithConcurrency(LANDING_SHOTS, 2, async (shot) => {
    await verifyShotMedia(shot, goodMedia, check);
  });
  assert.deepEqual(failures, [], `Landing media failures:\n${failures.join("\n")}`);
});

async function copyShotFiles(dir: string, shotId: string): Promise<void> {
  await Promise.all(["webm", "mp4", "avif", "webp"].map((ext) =>
    copyFile(path.join(goodMedia, `${shotId}.${ext}`), path.join(dir, `${shotId}.${ext}`)),
  ));
}

async function zeroNonKeyPacket(mp4File: string): Promise<void> {
  const { stdout } = await exec("ffprobe", [
    "-v", "error", "-show_entries", "packet=pos,size,flags", "-of", "json", mp4File,
  ]);
  const packets = (JSON.parse(stdout) as { packets?: { pos?: string; size?: string; flags?: string }[] }).packets ?? [];
  const target = packets.slice(25, 35).find((packet) => !(packet.flags ?? "").includes("K"));
  assert.ok(target?.pos && target.size, "expected a non-key packet between frames 25 and 35");
  const handle = await open(mp4File, "r+");
  try {
    await handle.write(Buffer.alloc(Number(target.size)), 0, Number(target.size), Number(target.pos));
  } finally {
    await handle.close();
  }
}

async function rewriteMp4HeaderSeconds(mp4File: string, seconds: number, allBoxes: boolean): Promise<void> {
  const buf = Buffer.from(await readFile(mp4File));
  const mvhd = buf.indexOf(Buffer.from("mvhd"));
  assert.ok(mvhd >= 4 && buf[mvhd + 4] === 0, "expected version-0 mvhd box");
  const movieTs = buf.readUInt32BE(mvhd + 16);
  buf.writeUInt32BE(Math.round(seconds * movieTs), mvhd + 20);
  if (allBoxes) {
    const tkhd = buf.indexOf(Buffer.from("tkhd"));
    assert.ok(tkhd >= 4 && buf[tkhd + 4] === 0, "expected version-0 tkhd box");
    buf.writeUInt32BE(Math.round(seconds * movieTs), tkhd + 24);
    const mdhd = buf.indexOf(Buffer.from("mdhd"));
    assert.ok(mdhd >= 4 && buf[mdhd + 4] === 0, "expected version-0 mdhd box");
    const mediaTs = buf.readUInt32BE(mdhd + 16);
    buf.writeUInt32BE(Math.round(seconds * mediaTs), mdhd + 20);
    const elst = buf.indexOf(Buffer.from("elst"));
    if (elst >= 4 && buf[elst + 4] === 0 && buf.readUInt32BE(elst + 8) >= 1) {
      buf.writeUInt32BE(Math.round(seconds * movieTs), elst + 12);
    }
  }
  await writeFile(mp4File, buf);
}

test("check-landing-media passes good current flyover footage and rejects mismatched clips, broken posters, wrong headers, cut clips and damaged packets", { timeout: 90000 }, async (t) => {
  const scratch = await mkdtemp(path.join(os.tmpdir(), "noopolis-check-media-"));
  t.onTestFinished(async () => {
    await rm(scratch, { recursive: true, force: true });
  });

  const [badPairDir, badPostersDir, wrongPostersDir, damagedDir, wrongMvhdDir, wrongAllHeadersDir, cutClipDir] = await Promise.all([
    mkdtemp(path.join(scratch, "bad-pair-")),
    mkdtemp(path.join(scratch, "bad-posters-")),
    mkdtemp(path.join(scratch, "wrong-posters-")),
    mkdtemp(path.join(scratch, "damaged-packet-")),
    mkdtemp(path.join(scratch, "wrong-mvhd-")),
    mkdtemp(path.join(scratch, "wrong-all-headers-")),
    mkdtemp(path.join(scratch, "cut-clip-")),
  ]);
  const corruptVideo = path.join(scratch, "corrupt.mp4");
  const parisMp4Bytes = await readFile(path.join(goodMedia, "paris-eiffel.mp4"));
  await Promise.all([
    copyShotFiles(badPairDir, "paris-eiffel").then(() =>
      copyFile(path.join(goodMedia, "amsterdam-canals.mp4"), path.join(badPairDir, "paris-eiffel.mp4")),
    ),
    copyShotFiles(badPostersDir, "paris-eiffel").then(() => Promise.all([
      writeFile(path.join(badPostersDir, "paris-eiffel.avif"), "XXXX"),
      writeFile(path.join(badPostersDir, "paris-eiffel.webp"), "YYYY"),
    ])),
    copyShotFiles(wrongPostersDir, "paris-eiffel").then(() => Promise.all([
      copyFile(path.join(goodMedia, "amsterdam-canals.avif"), path.join(wrongPostersDir, "paris-eiffel.avif")),
      copyFile(path.join(goodMedia, "amsterdam-canals.webp"), path.join(wrongPostersDir, "paris-eiffel.webp")),
    ])),
    copyShotFiles(damagedDir, "paris-eiffel").then(() => zeroNonKeyPacket(path.join(damagedDir, "paris-eiffel.mp4"))),
    copyShotFiles(wrongMvhdDir, "paris-eiffel").then(() => rewriteMp4HeaderSeconds(path.join(wrongMvhdDir, "paris-eiffel.mp4"), 3, false)),
    copyShotFiles(wrongAllHeadersDir, "paris-eiffel").then(() => rewriteMp4HeaderSeconds(path.join(wrongAllHeadersDir, "paris-eiffel.mp4"), 30, true)),
    copyShotFiles(cutClipDir, "paris-eiffel").then(() =>
      writeFile(path.join(cutClipDir, "paris-eiffel.mp4"), parisMp4Bytes.subarray(0, Math.floor(parisMp4Bytes.length * 0.9))),
    ),
    writeFile(corruptVideo, "ZZZZ"),
  ]);

  // Run multi-shot good check first (<= 4 decoders), then isolated negative CLI checks two at a time (<= 4 decoders).
  const good = await runChecker(["--shot=paris-eiffel,amsterdam-canals", `--media=${goodMedia}`, `--scratch=${scratch}`]);
  assert.equal(good.exit, 0, `Expected good footage to pass, stderr: ${good.stderr}`);
  assert.match(good.stdout, /paris-eiffel:.*posters .*pair diff /);
  assert.match(good.stdout, /amsterdam-canals:.*posters .*pair diff /);

  const [badPair, badPosters, wrongPosters] = await runWithConcurrency(
    [badPairDir, badPostersDir, wrongPostersDir],
    2,
    (dir) => runChecker(["--shot=paris-eiffel", `--media=${dir}`, `--scratch=${scratch}`]),
  );
  assert.notEqual(badPair!.exit, 0);
  assert.match(badPair!.stderr, /WebM and MP4 frames diverge/);

  assert.notEqual(badPosters!.exit, 0);
  assert.match(badPosters!.stderr, /undecodable avif poster/);
  assert.match(badPosters!.stderr, /ffmpeg failed to decode webp poster pixels|undecodable webp poster/);

  assert.notEqual(wrongPosters!.exit, 0);
  assert.match(wrongPosters!.stderr, /paris-eiffel\.avif: poster differs from clip frame 0/);
  assert.match(wrongPosters!.stderr, /paris-eiffel\.webp: poster differs from clip frame 0/);

  const paris = LANDING_SHOTS.find((s) => s.id === "paris-eiffel")!;
  const record = (list: string[]) => (ok: boolean, source: string, reason: string): void => {
    if (!ok) list.push(`${source}: ${reason}`);
  };
  const encodingErrors: string[] = [];
  await checkVideoEncoding(path.join(goodMedia, "berlin-alexanderplatz.mp4"), paris, record(encodingErrors));
  assert.match(encodingErrors.join("\n"), /unexpected frame count 216 \(expected 240\)/);
  await assert.rejects(() => checkVideoEncoding(corruptVideo, paris, record(encodingErrors)));

  // A zeroed non-key packet leaves all 240 packet timestamps intact, so full decode must still catch the missing frame.
  const packetHeaderErrors: string[] = [];
  await checkVideoEncoding(path.join(damagedDir, "paris-eiffel.mp4"), paris, record(packetHeaderErrors));
  assert.deepEqual(packetHeaderErrors, [], "packet header probe alone still sees 240 packet timestamps");
  const damagedErrors: string[] = [];
  await verifyShotMedia(paris, damagedDir, record(damagedErrors));
  assert.match(damagedErrors.join("\n"), /decoded 239 frames \(expected 240\)/);
  assert.match(damagedErrors.join("\n"), /WebM \(240\) and MP4 \(239\) frame counts differ/);

  // Wrong MP4 container headers (both standalone mvhd=3s and all mvhd/tkhd/mdhd/elst=30s) and cut clips must fail.
  const wrongMvhdErrors: string[] = [];
  await checkVideoEncoding(path.join(wrongMvhdDir, "paris-eiffel.mp4"), paris, record(wrongMvhdErrors));
  assert.match(wrongMvhdErrors.join("\n"), /mvhd header duration 3\.000s disagrees with wanted 10\.000s \/ packets 10\.000s/);

  const wrongAllErrors: string[] = [];
  await verifyShotMedia(paris, wrongAllHeadersDir, record(wrongAllErrors));
  assert.match(wrongAllErrors.join("\n"), /mvhd header duration 30\.000s disagrees with wanted 10\.000s \/ packets 10\.000s/);
  assert.match(wrongAllErrors.join("\n"), /tkhd header duration 30\.000s disagrees/);
  assert.match(wrongAllErrors.join("\n"), /mdhd header duration 30\.000s disagrees/);
  assert.match(wrongAllErrors.join("\n"), /elst header duration 30\.000s disagrees/);

  const cutErrors: string[] = [];
  let cutRejected = false;
  try {
    await verifyShotMedia(paris, cutClipDir, record(cutErrors));
  } catch {
    cutRejected = true;
  }
  assert.ok(cutRejected || cutErrors.length > 0, "a truncated clip must fail verification");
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
