// Run after capture with the same --scratch directory. Requires ffmpeg and ffprobe.
import { execFile } from "node:child_process";
import { stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { parseCheckCliArgs } from "./landing-media-stage.ts";
import { readTraffic, type TrafficFrame, type TrafficSample } from "./landing-traffic-capture.ts";
import { assertValidLandingShots, cameraPath, easedTravel, LANDING_SHOTS, selectLandingShots, type LandingShot } from "./landing-shots.ts";

const exec = promisify(execFile);
const root = fileURLToPath(new URL("../../..", import.meta.url));
const defaultMediaDir = path.join(root, "website/public/landing");
const defaultScratchDir = path.join(root, ".local/landing-capture");
const cli = parseCheckCliArgs(process.argv.slice(2), { mediaDir: defaultMediaDir, scratchDir: defaultScratchDir });
if (cli.help) {
  console.log("Usage: node --conditions=noopolis-source packages/builder/scripts/check-landing-media.ts [--shot=<id1,id2>] [--media=<dir>] [--scratch=<dir>]");
  process.exit(0);
}
assertValidLandingShots(LANDING_SHOTS);
const selectedShots = selectLandingShots(LANDING_SHOTS, cli.shotIds);
const media = cli.mediaDir;
const scratch = cli.scratchDir;
const FRAME_BYTES = 320 * 180;
const MAX_VIDEO_BYTES = 1_500_000;
// Minimum visible change in average luma on the 0 to 255 scale.
const MIN_LIGHT_SWING = 7;
const MAX_PATH_STEP_VARIATION = 0.02;
const MAX_WALK_PX_PER_FRAME = 40;
const MAX_VEHICLE_PX_PER_FRAME = 100;
const MIN_TRAIN_COVERAGE = 0.15;
const MIN_TRAM_COVERAGE = 0.015;
const MIN_ROAD_VEHICLE_COVERAGE = 0.008;

interface VideoProbe {
  streams: { codec_type: string; width: number; height: number }[];
  frames: { best_effort_timestamp_time: string }[];
}

const failures: string[] = [];
function check(ok: boolean, source: string, reason: string): void {
  if (!ok) failures.push(`${source}: ${reason}`);
}

async function checkEncoding(file: string, shot: LandingShot): Promise<number> {
  const size = (await stat(file)).size;
  check(size <= MAX_VIDEO_BYTES, file, `${size} bytes exceeds 1.5 MB`);
  const { stdout } = await exec("ffprobe", [
    "-v", "error", "-show_entries", "stream=codec_type,width,height:frame=best_effort_timestamp_time",
    "-of", "json", file,
  ]);
  const { frames, streams } = JSON.parse(stdout) as VideoProbe;
  const video = streams[0];
  check(streams.length === 1 && video?.codec_type === "video" && video.width === 1920 && video.height === 1080,
    file, "expected one silent 1080p video stream");
  check(frames.length === Math.round(shot.durationSec * shot.fps), file, `unexpected frame count ${frames.length}`);
  const cadence = frames.every((frame, i) => Math.abs(Number(frame.best_effort_timestamp_time) - i / shot.fps) <= 0.001);
  check(cadence, file, "frame timestamps do not follow the configured cadence");
  return size;
}

function mean(frame: Uint8Array): number {
  return frame.reduce((sum, pixel) => sum + pixel, 0) / frame.length;
}

function meanDifference(a: Uint8Array, b: Uint8Array, offset = 0): number {
  return a.reduce((sum, pixel, i) => sum + Math.abs(pixel - (b[i] ?? 0) - offset), 0) / a.length;
}

async function checkPictures(file: string, shot: LandingShot): Promise<string> {
  const { stdout } = await exec("ffmpeg", [
    "-v", "error", "-i", file, "-vf", "scale=320:180:flags=area", "-pix_fmt", "gray", "-f", "rawvideo", "pipe:1",
  ], { encoding: "buffer", maxBuffer: FRAME_BYTES * (Math.round(shot.durationSec * shot.fps) + 1) });
  const count = stdout.length / FRAME_BYTES;
  const frames = Array.from({ length: count }, (_, i) => stdout.subarray(i * FRAME_BYTES, (i + 1) * FRAME_BYTES));
  const lumas = frames.map(mean);
  const swing = Math.max(...lumas) - Math.min(...lumas);
  check(!shot.expectLightChange || swing >= MIN_LIGHT_SWING, shot.id, `brightness swing ${swing.toFixed(1)} < ${MIN_LIGHT_SWING}`);
  if (shot.lockedCamera) return `luma swing ${swing.toFixed(1)}`;

  const differences = frames.slice(1).map((frame, i) => meanDifference(frame, frames[i]!, lumas[i + 1]! - lumas[i]!));
  // Uniform lighting changes and tiny codec residue cannot count as a new fly-over picture.
  const duplicates = differences.filter(delta => delta < 0.6).length;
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
  // The camera eases in and out, so each step is held to its share of the eased travel.
  const total = steps.reduce((sum, step) => sum + step, 0);
  const variation = Math.max(...steps.map((step, i) => {
    const expected = (easedTravel((i + 1) / (count - 1)) - easedTravel(i / (count - 1))) * total;
    return Math.abs(step / expected - 1);
  }));
  check(variation < MAX_PATH_STEP_VARIATION, shot.id, `camera steps vary by ${(variation * 100).toFixed(2)}%`);
  return `luma swing ${swing.toFixed(1)}, step ${average.toFixed(2)}u, max deviation ${(variation * 100).toFixed(2)}%, duplicates ${duplicates}, peak change ${peakJump.toFixed(2)}× local median`;
}

function percentile95(values: number[]): number {
  return values.sort((a, b) => a - b)[Math.floor(values.length * 0.95)] ?? 0;
}

async function visibleCrossingProgress(frames: readonly TrafficFrame[]): Promise<number> {
  const { berlinSociety } = await import("../src/simulation/cities/index.ts");
  const { cityMapLayout } = await import("../src/worlds/contract/index.ts");
  const crossings = cityMapLayout(berlinSociety()).streetPaths?.walkways?.filter(section => section.surface === "crossing") ?? [];
  const ranges = new Map<string, { first: number; last: number; min: number; max: number }>();
  for (const { frame, items } of frames) for (const actor of items) {
    if (actor.mode !== "walk") continue;
    const [x = 0, , z = 0] = actor.at;
    for (const crossing of crossings) {
      const [a, b] = crossing.points;
      if (!a || !b) continue;
      const dx = b[0] - a[0], dz = b[2] - a[2];
      const progress = ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz);
      if (!(progress > 0.05 && progress < 0.95) ||
        Math.hypot(a[0] + progress * dx - x, a[2] + progress * dz - z) > crossing.halfWidth) continue;
      const key = actor.id + "/" + crossing.id;
      const known = ranges.get(key);
      if (!known) ranges.set(key, { first: frame, last: frame, min: progress, max: progress });
      else {
        known.last = frame;
        known.min = Math.min(known.min, progress);
        known.max = Math.max(known.max, progress);
      }
    }
  }
  return Math.max(0, ...[...ranges.values()].filter(range => range.last - range.first >= 12)
    .map(range => range.max - range.min));
}

async function checkTraffic(shot: LandingShot): Promise<string> {
  const frames = await readTraffic(path.join(scratch, `${shot.id}-traffic.jsonl`));
  check(frames.length === Math.round(shot.durationSec * shot.fps) && frames.every((frame, i) => frame.frame === i),
    shot.id, "motion trace must cover every captured frame");
  const walkSteps: number[] = [], vehicleSteps: number[] = [];
  const tracks = new Map<string, {
    id: string; first: number; last: number; start: TrafficSample; end: TrafficSample;
    minX: number; maxX: number; minY: number; maxY: number; still: number; longestStill: number;
  }>();
  let previous = new Map<string, TrafficSample>();
  for (const { frame, items } of frames) {
    for (const item of items) {
      if (item.mode === "signal") continue;
      const prior = previous.get(item.id);
      const delta = prior ? Math.hypot(item.x - prior.x, item.y - prior.y) : 0;
      const track = tracks.get(item.id);
      if (track) {
        track.last = frame;
        track.end = item;
        track.minX = Math.min(track.minX, item.x); track.maxX = Math.max(track.maxX, item.x);
        track.minY = Math.min(track.minY, item.y); track.maxY = Math.max(track.maxY, item.y);
        track.still = prior && delta < 0.25 ? track.still + 1 : 0;
        track.longestStill = Math.max(track.longestStill, track.still);
      } else {
        tracks.set(item.id, { id: item.id, first: frame, last: frame, start: item, end: item,
          minX: item.x, maxX: item.x, minY: item.y, maxY: item.y, still: 0, longestStill: 0 });
      }
      if (delta > 0.25) (item.mode === "walk" ? walkSteps : vehicleSteps).push(delta);
    }
    previous = new Map(items.map(item => [item.id, item]));
  }
  const pace = [percentile95(walkSteps), percentile95(vehicleSteps)] as const;
  check(pace[0] <= MAX_WALK_PX_PER_FRAME && pace[1] <= MAX_VEHICLE_PX_PER_FRAME,
    shot.id, `moving 95th percentile is ${pace.map(n => n.toFixed(1)).join("/")} px/frame (walk/vehicle)`);
  const moving = [...tracks.values()].filter(track => Math.hypot(track.end.x - track.start.x, track.end.y - track.start.y) >= 60);
  const walkers = moving.filter(track => track.start.mode === "walk").length;
  const vehicles = moving.filter(track => ["drive", "van", "taxi", "bus", "tram"].includes(track.start.mode)).length;
  const boundaryCoverage = (frame: TrafficFrame | undefined, id: string) =>
    frame?.visible?.find(sample => sample.id === id)?.ratio ?? (frame?.items.some(item => item.id === id) ? Infinity : 0);
  const stationTrains = [...tracks.values()].filter(track => track.start.mode === "train" && track.longestStill >= shot.fps &&
    Math.hypot(track.maxX - track.minX, track.maxY - track.minY) >= 100 &&
    boundaryCoverage(frames[0], track.id) <= 0.002 && boundaryCoverage(frames.at(-1), track.id) <= 0.002);
  const visible = new Map<string, number>();
  for (const frame of frames) {
    for (const sample of frame.visible ?? []) {
      if (!shot.expectTrainStation || sample.stopped) visible.set(sample.id, Math.max(sample.ratio, visible.get(sample.id) ?? 0));
    }
  }
  const trainCoverage = Math.max(0, ...stationTrains.map(train => visible.get(train.id) ?? 0));
  const coverage = (modes: readonly string[]) => Math.max(0,
    ...moving.filter(track => modes.includes(track.start.mode)).map(track => visible.get(track.id) ?? 0));
  const tramCoverage = coverage(["tram"]);
  const roadCoverage = coverage(["drive", "van", "taxi", "bus"]);
  check(!shot.expectTrainStation || trainCoverage >= MIN_TRAIN_COVERAGE, shot.id,
    `no train entered, stopped, exited and covered 15% of the frame while stopped (best ${(trainCoverage * 100).toFixed(1)}%)`);
  const crossing = shot.expectIntersectionTraffic ? await visibleCrossingProgress(frames) : 0;
  const busy = vehicles >= 3 && crossing >= 0.65 && tramCoverage >= MIN_TRAM_COVERAGE && roadCoverage >= MIN_ROAD_VEHICLE_COVERAGE;
  check(!shot.expectIntersectionTraffic || busy, shot.id,
    "expected three passing vehicles, visible crossing progress, at least 1.5% tram and 0.8% road vehicle coverage");
  const size = shot.expectTrainStation ? `station coverage ${(trainCoverage * 100).toFixed(1)}%`
    : `tram/road coverage ${(tramCoverage * 100).toFixed(1)}/${(roadCoverage * 100).toFixed(1)}%, crossing progress ${(crossing * 100).toFixed(0)}%`;
  return `walk/vehicle p95 ${pace.map(n => n.toFixed(1)).join("/")}px/frame, walkers ${walkers}, vehicles ${vehicles}, ${size}`;

}

for (const shot of selectedShots) {
  try {
    const file = (extension: string) => path.join(media, `${shot.id}.${extension}`);
    const [webm, mp4] = await Promise.all([checkEncoding(file("webm"), shot), checkEncoding(file("mp4"), shot)]);
    const pictures = await checkPictures(file("webm"), shot);
    const traffic = shot.lockedCamera ? `, ${await checkTraffic(shot)}` : "";
    console.log(`${shot.id}: ${webm}/${mp4} B, ${pictures}${traffic}`);
  } catch (error) {
    failures.push(`${shot.id}: ${error instanceof Error ? error.message : String(error)}`);
  }
}
if (failures.length) {
  console.error(failures.join("\n"));
  process.exitCode = 1;
}
