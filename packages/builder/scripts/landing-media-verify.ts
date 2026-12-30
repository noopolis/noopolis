// Pure and ffmpeg-backed verification helpers for landing slideshow videos, posters and traffic traces.
import { execFile } from "node:child_process";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { cameraPath, easedTravel, type LandingShot } from "./landing-shots.ts";
import { mp4HeaderDurations } from "./landing-media-mp4.ts";
import { verifiedStationTrainCoverage, worldMeters } from "./landing-train-dwell.ts";
import type { TrafficFrame, TrafficSample } from "./landing-traffic-capture.ts";

const exec = promisify(execFile);

export const FRAME_WIDTH = 320;
export const FRAME_HEIGHT = 180;
export const FRAME_BYTES = FRAME_WIDTH * FRAME_HEIGHT;
export const EXPECTED_WIDTH = 1920;
export const EXPECTED_HEIGHT = 1080;
export const MAX_VIDEO_BYTES = 1_500_000;
export const MIN_LIGHT_SWING = 7;
export const MAX_PATH_STEP_VARIATION = 0.02;
export const MAX_POSTER_LUMA_DIFF = 8;
export const MAX_VIDEO_PAIR_LUMA_DIFF = 12;
export const MAX_WALK_PX_PER_FRAME = 40;
export const MAX_VEHICLE_PX_PER_FRAME = 100;
export const MIN_TRAIN_COVERAGE = 0.15;
export const MIN_TRAM_COVERAGE = 0.015;
export const MIN_ROAD_VEHICLE_COVERAGE = 0.008;
// Moving aerial intersection shots sit ~3x further back (~1/9th pixel area) than street-level locked cameras.
export const MIN_AERIAL_TRAM_COVERAGE = 0.001;
export const MIN_AERIAL_ROAD_VEHICLE_COVERAGE = 0.0008;
// World thresholds in metres (converted from CITY_UNIT = 2.4 m in landing-train-dwell.ts).
export const MIN_MOVING_WORLD_METERS = 9.6;
export const MIN_SILHOUETTE_WORLD_METERS = 2.4;

export const MAX_DURATION_DRIFT_SEC = 0.05;

export type CheckFn = (ok: boolean, source: string, reason: string) => void;

interface StreamProbe {
  format?: { duration?: string };
  streams?: { codec_type?: string; codec_name?: string; width?: number; height?: number; duration?: string }[];
  packets?: { pts_time?: string }[];
}

export function mean(frame: Uint8Array): number {
  let sum = 0;
  for (let i = 0; i < frame.length; i++) sum += frame[i]!;
  return sum / frame.length;
}

export function meanDifference(a: Uint8Array, b: Uint8Array, offset = 0): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i]! - (b[i] ?? 0) - offset);
  return sum / a.length;
}

export async function decodeGrayFrames(file: string, expectedFrames: number, maxFrames?: number): Promise<Uint8Array[]> {
  // Passthrough keeps every decoded picture one-for-one so ffmpeg cannot duplicate a neighbor to hide a dropped frame.
  const args = ["-v", "error", "-i", file, "-fps_mode", "passthrough", "-vf", `scale=${FRAME_WIDTH}:${FRAME_HEIGHT}:flags=area`, "-pix_fmt", "gray"];
  if (maxFrames !== undefined) args.push("-frames:v", String(maxFrames));
  args.push("-f", "rawvideo", "pipe:1");
  const { stdout, stderr } = await exec("ffmpeg", args, {
    encoding: "buffer",
    maxBuffer: FRAME_BYTES * Math.max(expectedFrames + 4, 16),
  });
  if (stdout.length === 0 || stdout.length % FRAME_BYTES !== 0) {
    throw Error(`unable to decode ${FRAME_WIDTH}x${FRAME_HEIGHT} frames (${stdout.length} bytes)`);
  }
  const count = stdout.length / FRAME_BYTES;
  const decodeError = stderr.toString("utf8").trim();
  if (decodeError && count === expectedFrames) {
    throw Error(`decoder reported errors while decoding ${file}: ${decodeError.split("\n")[0]}`);
  }
  return Array.from({ length: count }, (_, i) => stdout.subarray(i * FRAME_BYTES, (i + 1) * FRAME_BYTES));
}

export function paritySampleIndices(frameCount: number): number[] {
  if (frameCount <= 0) return [];
  const last = frameCount - 1;
  return [...new Set([0, Math.floor(last * 0.25), Math.floor(last * 0.5), Math.floor(last * 0.75), last])];
}

export async function checkVideoEncoding(file: string, shot: LandingShot, check: CheckFn): Promise<number> {
  const bytes = await readFile(file);
  const size = bytes.length;
  check(size > 0 && size <= MAX_VIDEO_BYTES, file, `${size} bytes must be between 1 B and 1.5 MB`);
  // Inspect container header durations and packet timestamps without decoding 1080p pixels a second time in ffprobe.
  const { stdout } = await exec("ffprobe", [
    "-v", "error", "-show_entries", "format=duration:stream=codec_type,codec_name,width,height,duration:packet=pts_time",
    "-of", "json", file,
  ]);
  const parsed = JSON.parse(stdout) as StreamProbe;
  const streams = parsed.streams ?? [];
  const timestamps = (parsed.packets ?? []).map((packet) => Number(packet.pts_time)).sort((a, b) => a - b);
  const video = streams[0];
  check(
    streams.length === 1 && video?.codec_type === "video" && video.width === EXPECTED_WIDTH && video.height === EXPECTED_HEIGHT,
    file,
    "expected one silent 1080p video stream",
  );
  const expectedCount = Math.round(shot.durationSec * shot.fps);
  check(timestamps.length === expectedCount, file, `unexpected frame count ${timestamps.length} (expected ${expectedCount})`);
  const cadence = timestamps.every((time, i) => Number.isFinite(time) && Math.abs(time - i / shot.fps) <= 0.001);
  check(cadence, file, "frame timestamps do not follow the configured cadence");
  const packetSec = timestamps.length > 0 ? (timestamps.at(-1)! - timestamps[0]!) + 1 / shot.fps : 0;
  check(
    Math.abs(packetSec - shot.durationSec) <= MAX_DURATION_DRIFT_SEC,
    file,
    `packet duration ${packetSec.toFixed(3)}s does not match wanted ${shot.durationSec.toFixed(3)}s`,
  );
  const headerDurations: [string, number][] = [];
  if (parsed.format?.duration !== undefined) headerDurations.push(["format", Number(parsed.format.duration)]);
  if (video?.duration !== undefined) headerDurations.push(["stream", Number(video.duration)]);
  if (file.endsWith(".mp4")) {
    const boxes = mp4HeaderDurations(bytes);
    for (const box of ["mvhd", "tkhd", "mdhd"] as const) {
      check(Number.isFinite(boxes[box]), file, `missing MP4 ${box} duration header`);
    }
    for (const [box, sec] of Object.entries(boxes)) headerDurations.push([box, sec]);
  }
  check(headerDurations.length > 0, file, "missing container duration header");
  for (const [label, headerSec] of headerDurations) {
    check(
      Number.isFinite(headerSec) &&
        Math.abs(headerSec - shot.durationSec) <= MAX_DURATION_DRIFT_SEC &&
        Math.abs(headerSec - packetSec) <= MAX_DURATION_DRIFT_SEC,
      file,
      `${label} header duration ${headerSec.toFixed(3)}s disagrees with wanted ${shot.durationSec.toFixed(3)}s / packets ${packetSec.toFixed(3)}s`,
    );
  }
  return size;
}

export async function checkPosterMedia(
  file: string,
  format: "avif" | "webp",
  referenceFrame0: Uint8Array,
  check: CheckFn,
): Promise<{ size: number; diff: number }> {
  const info = await stat(file).catch(() => null);
  if (!info || !info.isFile() || info.size <= 0) {
    check(false, file, "poster file is missing or empty");
    return { size: 0, diff: Infinity };
  }
  let probe: StreamProbe;
  try {
    const { stdout } = await exec("ffprobe", [
      "-v", "error", "-show_entries", "stream=codec_type,codec_name,width,height",
      "-of", "json", file,
    ]);
    probe = JSON.parse(stdout) as StreamProbe;
  } catch {
    check(false, file, `undecodable ${format} poster`);
    return { size: info.size, diff: Infinity };
  }
  const streams = probe.streams ?? [];
  const stream = streams[0];
  const expectedCodec = format === "avif" ? "av1" : "webp";
  check(
    streams.length === 1 &&
      stream?.codec_type === "video" &&
      stream.codec_name === expectedCodec &&
      stream.width === EXPECTED_WIDTH &&
      stream.height === EXPECTED_HEIGHT,
    file,
    `expected one ${EXPECTED_WIDTH}x${EXPECTED_HEIGHT} ${expectedCodec} poster (got ${stream?.codec_name ?? "none"} ${stream?.width ?? 0}x${stream?.height ?? 0})`,
  );

  let decoded: Uint8Array[];
  try {
    decoded = await decodeGrayFrames(file, 1, 1);
  } catch {
    check(false, file, `ffmpeg failed to decode ${format} poster pixels`);
    return { size: info.size, diff: Infinity };
  }
  const posterFrame = decoded[0];
  if (!posterFrame) {
    check(false, file, `decoded zero frames from ${format} poster`);
    return { size: info.size, diff: Infinity };
  }
  const diff = meanDifference(posterFrame, referenceFrame0);
  check(
    diff <= MAX_POSTER_LUMA_DIFF,
    file,
    `poster differs from clip frame 0 by ${diff.toFixed(2)} luma (max ${MAX_POSTER_LUMA_DIFF})`,
  );
  return { size: info.size, diff };
}

export function checkVideoPairParity(
  webmFrames: readonly Uint8Array[],
  mp4Frames: readonly Uint8Array[],
  shotId: string,
  check: CheckFn,
): number {
  if (webmFrames.length === 0 || webmFrames.length !== mp4Frames.length) {
    check(false, shotId, `WebM (${webmFrames.length}) and MP4 (${mp4Frames.length}) frame counts differ`);
    return Infinity;
  }
  const sampleIndices = paritySampleIndices(webmFrames.length);
  const maxDiff = Math.max(...sampleIndices.map((idx) => meanDifference(webmFrames[idx]!, mp4Frames[idx]!)));
  check(
    maxDiff <= MAX_VIDEO_PAIR_LUMA_DIFF,
    shotId,
    `WebM and MP4 frames diverge by ${maxDiff.toFixed(2)} luma (max ${MAX_VIDEO_PAIR_LUMA_DIFF})`,
  );
  return maxDiff;
}

export async function runWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const run = async (): Promise<void> => {
    while (next < items.length) {
      const index = next++;
      results[index] = await worker(items[index]!, index);
    }
  };
  await Promise.all(Array.from({ length: Math.min(Math.max(1, limit), items.length) }, run));
  return results;
}

export interface ShotMediaSummary {
  webmSize: number;
  mp4Size: number;
  avif: { size: number; diff: number };
  webp: { size: number; diff: number };
  pairDiff: number;
  pictures: string;
}

export async function verifyShotMedia(shot: LandingShot, mediaDir: string, check: CheckFn): Promise<ShotMediaSummary> {
  const file = (ext: string) => path.join(mediaDir, `${shot.id}.${ext}`);
  const expectedFrames = Math.round(shot.durationSec * shot.fps);
  const [webmSize, mp4Size] = await Promise.all([
    checkVideoEncoding(file("webm"), shot, check),
    checkVideoEncoding(file("mp4"), shot, check),
  ]);
  // Decode every frame of both clips once in parallel so damaged packets cannot hide behind intact headers.
  const [webmFrames, mp4Frames] = await Promise.all([
    decodeGrayFrames(file("webm"), expectedFrames),
    decodeGrayFrames(file("mp4"), expectedFrames),
  ]);
  check(webmFrames.length === expectedFrames, file("webm"), `decoded ${webmFrames.length} frames (expected ${expectedFrames})`);
  check(mp4Frames.length === expectedFrames, file("mp4"), `decoded ${mp4Frames.length} frames (expected ${expectedFrames})`);
  const pictures = checkPictureSequence(webmFrames, shot, check);
  const pairDiff = checkVideoPairParity(webmFrames, mp4Frames, shot.id, check);
  const frame0 = webmFrames[0];
  if (!frame0) throw Error(`${shot.id}: decoded zero frames from webm clip`);
  const [avif, webp] = await Promise.all([
    checkPosterMedia(file("avif"), "avif", frame0, check),
    checkPosterMedia(file("webp"), "webp", frame0, check),
  ]);
  return { webmSize, mp4Size, avif, webp, pairDiff, pictures };
}

export function checkPictureSequence(frames: readonly Uint8Array[], shot: LandingShot, check: CheckFn): string {
  const count = frames.length;
  const lumas = frames.map(mean);
  const swing = Math.max(...lumas) - Math.min(...lumas);
  check(!shot.expectLightChange || swing >= MIN_LIGHT_SWING, shot.id, `brightness swing ${swing.toFixed(1)} < ${MIN_LIGHT_SWING}`);
  if (shot.lockedCamera) return `luma swing ${swing.toFixed(1)}`;

  const differences = frames.slice(1).map((frame, i) => meanDifference(frame, frames[i]!, lumas[i + 1]! - lumas[i]!));
  // Uniform lighting changes and tiny codec residue cannot count as a new fly-over picture.
  const duplicates = differences.filter((delta) => delta < 0.6).length;
  check(duplicates === 0, shot.id, `${duplicates} near-duplicate adjacent pictures`);
  const peakJump = Math.max(...differences.map((delta, i) => {
    const neighborhood = differences.slice(Math.max(0, i - 4), i + 5).sort((a, b) => a - b);
    return delta / Math.max(0.6, neighborhood[Math.floor(neighborhood.length / 2)]!);
  }));
  check(peakJump < 2, shot.id, `a frame changes ${peakJump.toFixed(2)}× more than nearby frames`);
  const sceneChange = meanDifference(frames[0]!, frames.at(-1)!, lumas[0]! - lumas.at(-1)!);
  check(sceneChange > 9, shot.id, `first and last scenes differ by only ${sceneChange.toFixed(1)} luma`);
  const pose = cameraPath(shot.keyframes);
  const steps = differences.map((_, i) => {
    const [x, y, z] = pose(i / (count - 1)).anchor;
    const [nx, ny, nz] = pose((i + 1) / (count - 1)).anchor;
    return Math.hypot(nx - x, ny - y, nz - z);
  });
  const average = steps.reduce((sum, step) => sum + step, 0) / steps.length;
  const total = steps.reduce((sum, step) => sum + step, 0);
  const variation = Math.max(...steps.map((step, i) => {
    const expected = (easedTravel((i + 1) / (count - 1)) - easedTravel(i / (count - 1))) * total;
    return Math.abs(step / expected - 1);
  }));
  check(variation < MAX_PATH_STEP_VARIATION, shot.id, `camera steps vary by ${(variation * 100).toFixed(2)}%`);
  return `luma swing ${swing.toFixed(1)}, step ${average.toFixed(2)}u, max deviation ${(variation * 100).toFixed(2)}%, duplicates ${duplicates}, peak change ${peakJump.toFixed(2)}× local median`;
}

export function needsTrafficTrace(shot: LandingShot): boolean {
  return Boolean(shot.lockedCamera || shot.expectIntersectionTraffic || shot.expectTrainStation);
}

function percentile95(values: number[]): number {
  return [...values].sort((a, b) => a - b)[Math.floor(values.length * 0.95)] ?? 0;
}

export function analyzeTrafficTrace(
  frames: readonly TrafficFrame[],
  shot: LandingShot,
  crossingProgress: number,
  check: CheckFn,
): string {
  const expectedFrames = Math.round(shot.durationSec * shot.fps);
  check(
    frames.length === expectedFrames && frames.every((frame, i) => frame.frame === i),
    shot.id,
    `motion trace must cover all ${expectedFrames} captured frames (got ${frames.length})`,
  );
  const walkSteps: number[] = [];
  const vehicleSteps: number[] = [];
  const tracks = new Map<string, { id: string; start: TrafficSample; end: TrafficSample }>();
  let previous = new Map<string, TrafficSample>();
  for (const { items } of frames) {
    for (const item of items) {
      if (item.mode === "signal") continue;
      const prior = previous.get(item.id);
      const delta = prior ? Math.hypot(item.x - prior.x, item.y - prior.y) : 0;
      const track = tracks.get(item.id);
      if (track) track.end = item;
      else tracks.set(item.id, { id: item.id, start: item, end: item });
      if (delta > 0.25) (item.mode === "walk" ? walkSteps : vehicleSteps).push(delta);
    }
    previous = new Map(items.map((item) => [item.id, item]));
  }
  const pace = [percentile95(walkSteps), percentile95(vehicleSteps)] as const;
  check(
    pace[0] <= MAX_WALK_PX_PER_FRAME && pace[1] <= MAX_VEHICLE_PX_PER_FRAME,
    shot.id,
    `moving 95th percentile is ${pace.map((n) => n.toFixed(1)).join("/")} px/frame (walk/vehicle)`,
  );
  // Locked shots measure screen travel; moving-camera shots use world metres so camera pan cannot fake motion.
  const moving = [...tracks.values()].filter((track) => shot.lockedCamera
    ? Math.hypot(track.end.x - track.start.x, track.end.y - track.start.y) >= 60
    : worldMeters(track.start.at, track.end.at) >= MIN_MOVING_WORLD_METERS);
  const walkers = moving.filter((track) => track.start.mode === "walk").length;
  const vehicles = moving.filter((track) => ["drive", "van", "taxi", "bus", "tram"].includes(track.start.mode)).length;
  const visible = new Map<string, number>();
  for (const frame of frames) {
    for (const sample of frame.visible ?? []) {
      if (!shot.expectTrainStation || sample.stopped) visible.set(sample.id, Math.max(sample.ratio, visible.get(sample.id) ?? 0));
    }
  }
  const trainCoverage = shot.expectTrainStation
    ? verifiedStationTrainCoverage(frames, { lockedCamera: Boolean(shot.lockedCamera), minDwellFrames: shot.fps })
    : 0;
  // Wider aerial coverage thresholds apply only to an explicit moving intersection shot, never to street-level cameras.
  const widerIntersection = !shot.lockedCamera && shot.shotType === "intersection";
  const silhouetteTracks = widerIntersection
    ? [...tracks.values()].filter((track) => worldMeters(track.start.at, track.end.at) >= MIN_SILHOUETTE_WORLD_METERS)
    : moving;
  const coverage = (modes: readonly string[]) => Math.max(0,
    ...silhouetteTracks.filter((track) => modes.includes(track.start.mode)).map((track) => visible.get(track.id) ?? 0));
  const tramCoverage = coverage(["tram"]);
  const roadCoverage = coverage(["drive", "van", "taxi", "bus"]);
  const minTramCoverage = widerIntersection ? MIN_AERIAL_TRAM_COVERAGE : MIN_TRAM_COVERAGE;
  const minRoadCoverage = widerIntersection ? MIN_AERIAL_ROAD_VEHICLE_COVERAGE : MIN_ROAD_VEHICLE_COVERAGE;
  check(
    !shot.expectTrainStation || trainCoverage >= MIN_TRAIN_COVERAGE,
    shot.id,
    `no train entered, stopped, exited and covered 15% of the frame while stopped (best ${(trainCoverage * 100).toFixed(1)}%)`,
  );
  const busy = vehicles >= 3 && crossingProgress >= 0.65 && tramCoverage >= minTramCoverage && roadCoverage >= minRoadCoverage;
  check(
    !shot.expectIntersectionTraffic || busy,
    shot.id,
    `expected three passing vehicles, visible crossing progress >= 65%, tram >= ${(minTramCoverage * 100).toFixed(2)}% and road >= ${(minRoadCoverage * 100).toFixed(2)}% (got vehicles=${vehicles}, crossing=${(crossingProgress * 100).toFixed(0)}%, tram=${(tramCoverage * 100).toFixed(2)}%, road=${(roadCoverage * 100).toFixed(2)}%)`,
  );
  const size = shot.expectTrainStation
    ? `station coverage ${(trainCoverage * 100).toFixed(1)}%`
    : `tram/road coverage ${(tramCoverage * 100).toFixed(2)}/${(roadCoverage * 100).toFixed(2)}%, crossing progress ${(crossingProgress * 100).toFixed(0)}%`;
  return `walk/vehicle p95 ${pace.map((n) => n.toFixed(1)).join("/")}px/frame, walkers ${walkers}, vehicles ${vehicles}, ${size}`;
}
