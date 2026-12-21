// Pure and ffmpeg-backed verification helpers for landing slideshow videos, posters and traffic traces.
import { execFile } from "node:child_process";
import { stat } from "node:fs/promises";
import { promisify } from "node:util";
import { cameraPath, easedTravel, type LandingShot } from "./landing-shots.ts";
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
export const MIN_MOVING_WORLD_METERS = 4;
export const MIN_SILHOUETTE_WORLD_METERS = 1;
export const MAX_TRAIN_DWELL_WORLD_STEP = 0.05;
export const MAX_TRAIN_DWELL_WORLD_DRIFT = 0.15;
export const MIN_TRAIN_APPROACH_METERS = 5;
export const MIN_TRAIN_DEPARTURE_METERS = 1;

export type CheckFn = (ok: boolean, source: string, reason: string) => void;

interface StreamProbe {
  streams?: { codec_type?: string; codec_name?: string; width?: number; height?: number }[];
  frames?: { best_effort_timestamp_time?: string }[];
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
  const args = ["-v", "error", "-i", file, "-vf", `scale=${FRAME_WIDTH}:${FRAME_HEIGHT}:flags=area`, "-pix_fmt", "gray"];
  if (maxFrames !== undefined) args.push("-frames:v", String(maxFrames));
  args.push("-f", "rawvideo", "pipe:1");
  const { stdout } = await exec("ffmpeg", args, {
    encoding: "buffer",
    maxBuffer: FRAME_BYTES * Math.max(expectedFrames + 4, 16),
  });
  if (stdout.length === 0 || stdout.length % FRAME_BYTES !== 0) {
    throw Error(`unable to decode ${FRAME_WIDTH}x${FRAME_HEIGHT} frames (${stdout.length} bytes)`);
  }
  const count = stdout.length / FRAME_BYTES;
  return Array.from({ length: count }, (_, i) => stdout.subarray(i * FRAME_BYTES, (i + 1) * FRAME_BYTES));
}

export async function checkVideoEncoding(file: string, shot: LandingShot, check: CheckFn): Promise<number> {
  const size = (await stat(file)).size;
  check(size > 0 && size <= MAX_VIDEO_BYTES, file, `${size} bytes must be between 1 B and 1.5 MB`);
  const { stdout } = await exec("ffprobe", [
    "-v", "error", "-show_entries", "stream=codec_type,codec_name,width,height:frame=best_effort_timestamp_time",
    "-of", "json", file,
  ]);
  const parsed = JSON.parse(stdout) as StreamProbe;
  const streams = parsed.streams ?? [];
  const frames = parsed.frames ?? [];
  const video = streams[0];
  check(
    streams.length === 1 && video?.codec_type === "video" && video.width === EXPECTED_WIDTH && video.height === EXPECTED_HEIGHT,
    file,
    "expected one silent 1080p video stream",
  );
  const expectedCount = Math.round(shot.durationSec * shot.fps);
  check(frames.length === expectedCount, file, `unexpected frame count ${frames.length} (expected ${expectedCount})`);
  const cadence = frames.every((frame, i) => Math.abs(Number(frame.best_effort_timestamp_time) - i / shot.fps) <= 0.001);
  check(cadence, file, "frame timestamps do not follow the configured cadence");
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
  const last = webmFrames.length - 1;
  const sampleIndices = [...new Set([0, Math.floor(last * 0.25), Math.floor(last * 0.5), Math.floor(last * 0.75), last])];
  const maxDiff = Math.max(...sampleIndices.map((idx) => meanDifference(webmFrames[idx]!, mp4Frames[idx]!)));
  check(
    maxDiff <= MAX_VIDEO_PAIR_LUMA_DIFF,
    shotId,
    `WebM and MP4 frames diverge by ${maxDiff.toFixed(2)} luma (max ${MAX_VIDEO_PAIR_LUMA_DIFF})`,
  );
  return maxDiff;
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

function worldTravel(a: readonly number[], b: readonly number[]): number {
  return Math.hypot((b[0] ?? 0) - (a[0] ?? 0), (b[2] ?? 0) - (a[2] ?? 0));
}

interface TrainDwellSample {
  readonly frame: number;
  readonly at: readonly number[];
  readonly stopped: boolean;
}

/**
 * Verifies a single train identity arrived in view, held a sustained world-stable stopped dwell
 * (>= minDwellFrames), departed in view, and achieved measured stoppage coverage during that dwell.
 * Works identically on locked and moving cameras because dwell stability and travel use world coordinates.
 */
function verifiedStationTrainCoverage(
  samples: readonly TrainDwellSample[],
  visibleStoppedByFrame: ReadonlyMap<number, number>,
  minDwellFrames: number,
  boundaryStart: number,
  boundaryEnd: number,
): number {
  if (samples.length < minDwellFrames + 2 || boundaryStart > 0.002 || boundaryEnd > 0.002) return 0;

  let bestStart = -1;
  let bestEnd = -1;
  let runStart = -1;
  for (let i = 0; i < samples.length; i++) {
    const cur = samples[i]!;
    if (!cur.stopped) {
      runStart = -1;
      continue;
    }
    if (runStart < 0) {
      runStart = i;
    } else {
      const prev = samples[i - 1]!;
      const anchor = samples[runStart]!;
      const consecutive = cur.frame === prev.frame + 1;
      const stable = worldTravel(prev.at, cur.at) <= MAX_TRAIN_DWELL_WORLD_STEP &&
        worldTravel(anchor.at, cur.at) <= MAX_TRAIN_DWELL_WORLD_DRIFT;
      if (!consecutive || !stable) runStart = i;
    }
    if (i - runStart + 1 > bestEnd - bestStart + 1) {
      bestStart = runStart;
      bestEnd = i;
    }
  }

  if (bestStart < 0 || bestEnd - bestStart + 1 < minDwellFrames) return 0;
  const first = samples[0]!;
  const last = samples.at(-1)!;
  const dwellStart = samples[bestStart]!;
  const dwellEnd = samples[bestEnd]!;
  if (bestStart === 0 || bestEnd === samples.length - 1 || last.stopped) return 0;
  if (worldTravel(first.at, dwellStart.at) < MIN_TRAIN_APPROACH_METERS) return 0;
  if (worldTravel(dwellEnd.at, last.at) < MIN_TRAIN_DEPARTURE_METERS) return 0;

  let maxCoverage = 0;
  for (let i = bestStart; i <= bestEnd; i++) {
    const ratio = visibleStoppedByFrame.get(samples[i]!.frame) ?? 0;
    if (ratio > maxCoverage) maxCoverage = ratio;
  }
  return maxCoverage;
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
  // Locked shots measure screen travel; moving-camera shots use world displacement so camera pan cannot fake motion.
  const moving = [...tracks.values()].filter((track) => shot.lockedCamera
    ? Math.hypot(track.end.x - track.start.x, track.end.y - track.start.y) >= 60
    : worldTravel(track.start.at, track.end.at) >= MIN_MOVING_WORLD_METERS);
  const walkers = moving.filter((track) => track.start.mode === "walk").length;
  const vehicles = moving.filter((track) => ["drive", "van", "taxi", "bus", "tram"].includes(track.start.mode)).length;
  const boundaryCoverage = (frame: TrafficFrame | undefined, id: string) =>
    frame?.visible?.find((sample) => sample.id === id)?.ratio ?? (frame?.items.some((item) => item.id === id) ? Infinity : 0);
  const trainSamples = new Map<string, TrainDwellSample[]>();
  const trainStoppedVisible = new Map<string, Map<number, number>>();
  const visible = new Map<string, number>();
  for (const frame of frames) {
    for (const item of frame.items) {
      if (item.mode !== "train") continue;
      let list = trainSamples.get(item.id);
      if (!list) {
        list = [];
        trainSamples.set(item.id, list);
      }
      list.push({ frame: frame.frame, at: item.at, stopped: item.stopped });
    }
    for (const sample of frame.visible ?? []) {
      if (!shot.expectTrainStation || sample.stopped) visible.set(sample.id, Math.max(sample.ratio, visible.get(sample.id) ?? 0));
      if (sample.stopped) {
        let byFrame = trainStoppedVisible.get(sample.id);
        if (!byFrame) {
          byFrame = new Map();
          trainStoppedVisible.set(sample.id, byFrame);
        }
        byFrame.set(frame.frame, Math.max(sample.ratio, byFrame.get(frame.frame) ?? 0));
      }
    }
  }
  const trainCoverage = Math.max(
    0,
    ...[...trainSamples.entries()].map(([id, samples]) =>
      verifiedStationTrainCoverage(
        samples,
        trainStoppedVisible.get(id) ?? new Map<number, number>(),
        shot.fps,
        boundaryCoverage(frames[0], id),
        boundaryCoverage(frames.at(-1), id),
      )),
  );
  // Wider aerial coverage thresholds apply only to an explicit moving intersection shot, never to street-level cameras.
  const widerIntersection = !shot.lockedCamera && shot.shotType === "intersection";
  const silhouetteTracks = widerIntersection
    ? [...tracks.values()].filter((track) => worldTravel(track.start.at, track.end.at) >= MIN_SILHOUETTE_WORLD_METERS)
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
