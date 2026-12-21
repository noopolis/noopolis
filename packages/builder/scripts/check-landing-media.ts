// Run after capture with the same --scratch directory. Requires ffmpeg and ffprobe.
import { access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseCheckCliArgs } from "./landing-media-stage.ts";
import {
  analyzeTrafficTrace,
  checkPictureSequence,
  checkPosterMedia,
  checkVideoEncoding,
  checkVideoPairParity,
  decodeGrayFrames,
  needsTrafficTrace,
} from "./landing-media-verify.ts";
import { readTraffic, type TrafficFrame } from "./landing-traffic-capture.ts";
import { assertValidLandingShots, landingShotCatalog, selectLandingShots, type LandingShot } from "./landing-shots.ts";

const root = fileURLToPath(new URL("../../..", import.meta.url));
const defaultMediaDir = path.join(root, "website/public/landing");
const defaultScratchDir = path.join(root, ".local/landing-capture");
const cli = parseCheckCliArgs(process.argv.slice(2), { mediaDir: defaultMediaDir, scratchDir: defaultScratchDir });
if (cli.help) {
  console.log("Usage: node --conditions=noopolis-source packages/builder/scripts/check-landing-media.ts [--examples] [--shot=<id1,id2>] [--media=<dir>] [--scratch=<dir>]");
  process.exit(0);
}
const catalog = landingShotCatalog(cli.includeExamples);
assertValidLandingShots(catalog);
const selectedShots = selectLandingShots(catalog, cli.shotIds);
const media = cli.mediaDir;
const scratch = cli.scratchDir;

const failures: string[] = [];
function check(ok: boolean, source: string, reason: string): void {
  if (!ok) failures.push(`${source}: ${reason}`);
}

async function visibleCrossingProgress(frames: readonly TrafficFrame[]): Promise<number> {
  const { berlinSociety } = await import("../src/simulation/cities/index.ts");
  const { cityMapLayout } = await import("../src/worlds/contract/index.ts");
  const crossings = cityMapLayout(berlinSociety()).streetPaths?.walkways?.filter((section) => section.surface === "crossing") ?? [];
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
  return Math.max(0, ...[...ranges.values()].filter((range) => range.last - range.first >= 12)
    .map((range) => range.max - range.min));
}

async function checkTraffic(shot: LandingShot): Promise<string> {
  const traceFile = path.join(scratch, `${shot.id}-traffic.jsonl`);
  const exists = await access(traceFile).then(() => true, () => false);
  if (!exists) {
    const promise = shot.expectIntersectionTraffic
      ? "expectIntersectionTraffic"
      : shot.expectTrainStation
        ? "expectTrainStation"
        : "lockedCamera";
    throw Error(`missing required traffic trace (${traceFile}) for ${promise}`);
  }
  const frames = await readTraffic(traceFile);
  const crossing = shot.expectIntersectionTraffic ? await visibleCrossingProgress(frames) : 0;
  return analyzeTrafficTrace(frames, shot, crossing, check);
}

for (const shot of selectedShots) {
  try {
    const file = (extension: string) => path.join(media, `${shot.id}.${extension}`);
    const expectedFrames = Math.round(shot.durationSec * shot.fps);
    const [webm, mp4] = await Promise.all([
      checkVideoEncoding(file("webm"), shot, check),
      checkVideoEncoding(file("mp4"), shot, check),
    ]);
    const [webmFrames, mp4Frames] = await Promise.all([
      decodeGrayFrames(file("webm"), expectedFrames),
      decodeGrayFrames(file("mp4"), expectedFrames),
    ]);
    const pictures = checkPictureSequence(webmFrames, shot, check);
    const pairDiff = checkVideoPairParity(webmFrames, mp4Frames, shot.id, check);
    const frame0 = webmFrames[0];
    if (!frame0) throw Error("decoded zero frames from webm clip");
    const [avif, webp] = await Promise.all([
      checkPosterMedia(file("avif"), "avif", frame0, check),
      checkPosterMedia(file("webp"), "webp", frame0, check),
    ]);
    const traffic = needsTrafficTrace(shot) ? `, ${await checkTraffic(shot)}` : "";
    console.log(
      `${shot.id}: ${webm}/${mp4} B, posters ${avif.size}/${webp.size} B (diff ${avif.diff.toFixed(2)}/${webp.diff.toFixed(2)}), pair diff ${pairDiff.toFixed(2)}, ${pictures}${traffic}`,
    );
  } catch (error) {
    failures.push(`${shot.id}: ${error instanceof Error ? error.message : String(error)}`);
  }
}
if (failures.length) {
  console.error(failures.join("\n"));
  process.exitCode = 1;
}
