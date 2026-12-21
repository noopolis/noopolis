// Repeatable headless capture, preview, validation and atomic staging script for the landing slideshow.
// Usage:
//   node --conditions=noopolis-source packages/builder/scripts/capture-landing-media.ts [flags]
//   Flags: --list | --validate | --dry-run | --preview | --scout | --check | --json
//          --shot=<id1,id2> | --scratch=<dir> | --out=<dir> | --port=<port>
import { execFile } from "node:child_process";
import { copyFile, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { encodeStillAvifAndWebp } from "./capture-helpers.ts";
import { launchChrome } from "./chrome-driver.ts";
import { applyCameraPose, captureSimulationStep, openShotPage, paintCaptureFrame, parseClockMinutes, readPageStats, readyTick } from "./landing-capture-page.ts";
import { buildContactSheet, buildMotionStrip, type ContactQuintet } from "./landing-contact-sheet.ts";
import { commitStagedShotMedia, parseCaptureCliArgs, stageShotOutputDir } from "./landing-media-stage.ts";
import {
  assertValidLandingShots,
  cameraPath,
  formatLandingShotTable,
  LANDING_SHOTS,
  resolveLandingTiming,
  selectLandingShots,
  type LandingShot,
} from "./landing-shots.ts";
import { screenshot, TrafficCapture } from "./landing-traffic-capture.ts";
import { encodeFlyover } from "./landing-video.ts";
import { serveDist } from "./static-site-driver.ts";

const execFileAsync = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../../..");
const defaultOutDir = path.join(repoRoot, "website/public/landing");
const defaultScratchDir = path.join(repoRoot, ".local/landing-capture");
const checkScriptPath = path.join(here, "check-landing-media.ts");
const CAPTURE_PORT = 55961;
const WIDTH = 1920;
const HEIGHT = 1080;
const MOTION_STRIP_SHOT = "paris-eiffel";
const MOTION_STRIP_FRAMES = 8;

const USAGE = [
  "Landing media CLI (single source: packages/builder/scripts/landing-shots.ts)",
  "",
  "Modes:",
  "  --list                 Print the shot list, coordinates and timings without launching Chrome.",
  "  --validate             Validate the shot list and any --shot filter without launching Chrome.",
  "  --dry-run              Validate and print the exact capture/staging plan without touching output.",
  "  --preview (or --scout) Capture a 5-frame contact sheet into scratch only; never touches production media.",
  "  (default)              Capture and encode selected shot(s) into staging, then commit atomically.",
  "",
  "Options:",
  "  --shot=<id1,id2>       Filter by one or more shot IDs (repeatable; fails on any typo).",
  "  --check                Verify staged media with check-landing-media.ts before committing to --out.",
  "  --scratch=<dir>        Scratch directory for frames, contact sheets and staging (default: .local/landing-capture).",
  "  --out=<dir>            Production media output directory (default: website/public/landing).",
  "  --port=<port>          Loopback port for serving packages/builder/dist (default: 55961).",
  "  --json                 Emit JSON output for --list or --dry-run.",
].join("\n");

async function verifyStagedShot(stagingDir: string, scratchDir: string, shotId: string): Promise<void> {
  const { stdout, stderr } = await execFileAsync(process.execPath, [
    "--conditions=noopolis-source",
    checkScriptPath,
    `--media=${stagingDir}`,
    `--scratch=${scratchDir}`,
    `--shot=${shotId}`,
  ]);
  if (stdout.trim()) console.log(stdout.trim());
  if (stderr.trim()) console.error(stderr.trim());
}

async function captureShot(
  origin: string,
  shot: LandingShot,
  opts: { preview: boolean; check: boolean; outDir: string; scratchDir: string },
): Promise<{ report: Record<string, unknown>; quintet?: ContactQuintet; motionStrip?: readonly string[] }> {
  const browser = await launchChrome();
  try {
    const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });

    await openShotPage(page, origin, shot);

    const startStats = await readPageStats(page);

    const framesDir = path.join(opts.scratchDir, "frames", shot.id);
    await rm(framesDir, { recursive: true, force: true });
    await mkdir(framesDir, { recursive: true });

    const totalFrames = Math.round(shot.durationSec * shot.fps);
    const startLightMin = parseClockMinutes(shot.targetTime);
    const motionStripDir = path.join(opts.scratchDir, "motion-strip");
    const motionStrip: string[] = [];
    if (!opts.preview && shot.id === MOTION_STRIP_SHOT) await mkdir(motionStripDir, { recursive: true });

    const stepMs = Number(await readyTick(page).getAttribute("data-capture-step-ms"));
    if (!(stepMs > 0)) throw Error("Capture simulation tick interval is unavailable.");
    const cdp = await page.context().newCDPSession(page);
    const frameIndices = opts.preview ? [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(t * (totalFrames - 1)))
      : Array.from({ length: totalFrames }, (_, index) => index);
    const sample = cameraPath(shot.keyframes);
    let sampledTick = 0;
    const traffic = shot.lockedCamera ? new TrafficCapture() : undefined;
    for (const i of frameIndices) {
      if (!opts.preview && i % (shot.fps * 2) === 0) console.log(shot.id, i, "/", totalFrames);
      const t = i / (totalFrames - 1);
      const tick = i * 1000 / (shot.fps * stepMs);
      while (sampledTick < Math.ceil(tick)) {
        await captureSimulationStep(page);
        sampledTick++;
      }
      if (!shot.lockedCamera || i === 0) await applyCameraPose(page, sample(t), shot.captureFov);
      await paintCaptureFrame(page, tick - sampledTick + 1, startLightMin + t * shot.lightingSweepMinutes);
      const framePath = path.join(framesDir, `frame-${String(i).padStart(4, "0")}.png`);
      const { data } = await screenshot(cdp);
      await writeFile(framePath, Buffer.from(data, "base64"));
      await traffic?.sample(page, cdp, i, totalFrames - 1, data, !!shot.expectTrainStation);
      if (!opts.preview && shot.id === MOTION_STRIP_SHOT && i < MOTION_STRIP_FRAMES) {
        const stripPath = path.join(motionStripDir, `frame-${String(i).padStart(2, "0")}.png`);
        await copyFile(framePath, stripPath);
        motionStrip.push(stripPath);
      }
    }
    const endStats = await readPageStats(page);
    await traffic?.write(path.join(opts.scratchDir, `${shot.id}-traffic.jsonl`));

    if (opts.preview) {
      console.log("[preview]", shot.id, { stepMs, start: startStats, end: endStats });
      const p = frameIndices.map((i) => path.join(framesDir, `frame-${String(i).padStart(4, "0")}.png`));
      return { report: { id: shot.id }, quintet: { id: shot.id, frames: [p[0]!, p[1]!, p[2]!, p[3]!, p[4]!] } };
    }

    const stagingDir = await stageShotOutputDir(opts.scratchDir, shot.id);
    const posterSizes = await encodeStillAvifAndWebp(path.join(framesDir, "frame-0000.png"), stagingDir, shot.id);
    const videoSizes = await encodeFlyover(framesDir, stagingDir, shot);
    if (opts.check) await verifyStagedShot(stagingDir, opts.scratchDir, shot.id);
    await commitStagedShotMedia(stagingDir, opts.outDir, shot.id);
    await rm(stagingDir, { recursive: true, force: true });

    const previewDir = path.join(opts.scratchDir, "quintets");
    await mkdir(previewDir, { recursive: true });
    const pick = (frac: number): string => path.join(framesDir, `frame-${String(Math.min(totalFrames - 1, Math.round(frac * (totalFrames - 1)))).padStart(4, "0")}.png`);
    const t0 = path.join(previewDir, `${shot.id}-000.png`);
    const t25 = path.join(previewDir, `${shot.id}-025.png`);
    const t50 = path.join(previewDir, `${shot.id}-050.png`);
    const t75 = path.join(previewDir, `${shot.id}-075.png`);
    const t100 = path.join(previewDir, `${shot.id}-100.png`);
    await copyFile(pick(0), t0);
    await copyFile(pick(0.25), t25);
    await copyFile(pick(0.5), t50);
    await copyFile(pick(0.75), t75);
    await copyFile(pick(1), t100);

    await rm(framesDir, { recursive: true, force: true });
    console.log(`[video] ${shot.id}:`, { start: startStats, end: endStats }, { ...posterSizes, ...videoSizes });
    return {
      report: { id: shot.id, kind: shot.kind, start: startStats, end: endStats, ...posterSizes, ...videoSizes },
      quintet: { id: shot.id, frames: [t0, t25, t50, t75, t100] },
      ...(motionStrip.length ? { motionStrip } : {}),
    };
  } finally {
    await browser.close();
  }
}

async function main(): Promise<void> {
  const cli = parseCaptureCliArgs(process.argv.slice(2), {
    outDir: defaultOutDir,
    scratchDir: defaultScratchDir,
    port: CAPTURE_PORT,
  });

  if (cli.mode === "help") {
    console.log(USAGE);
    return;
  }

  assertValidLandingShots(LANDING_SHOTS);
  const shots = selectLandingShots(LANDING_SHOTS, cli.shotIds);

  if (cli.mode === "list") {
    if (cli.json) {
      const payload = shots.map((shot, index) => ({
        index: index + 1,
        id: shot.id,
        city: shot.city,
        shotLabel: shot.shotLabel,
        title: shot.title,
        location: shot.location,
        durationSec: shot.durationSec,
        fps: shot.fps,
        timing: resolveLandingTiming(shot),
        targetTime: shot.targetTime,
        seed: shot.seed,
        weather: shot.weather,
        lockedCamera: Boolean(shot.lockedCamera),
        keyframes: shot.keyframes,
      }));
      console.log(JSON.stringify(payload, null, 2));
    } else {
      console.log(formatLandingShotTable(shots));
    }
    return;
  }

  if (cli.mode === "validate") {
    console.log(`Validated ${shots.length} of ${LANDING_SHOTS.length} landing shot(s): OK`);
    return;
  }

  if (cli.mode === "dry-run") {
    const plan = {
      mode: "dry-run",
      outDir: cli.outDir,
      scratchDir: cli.scratchDir,
      stagingRoot: path.join(cli.scratchDir, "staging"),
      port: cli.port,
      checkBeforeCommit: cli.check,
      shots: shots.map((shot) => ({
        id: shot.id,
        city: shot.city,
        frames: Math.round(shot.durationSec * shot.fps),
        timing: resolveLandingTiming(shot),
        lockedCamera: Boolean(shot.lockedCamera),
        outputs: ["avif", "webp", "webm", "mp4"].map((ext) => path.join(cli.outDir, `${shot.id}.${ext}`)),
      })),
    };
    if (cli.json) {
      console.log(JSON.stringify(plan, null, 2));
    } else {
      console.log(`[dry-run] ${shots.length} shot(s) validated; no browser launched and no files written.`);
      console.log(`  staging: ${plan.stagingRoot}`);
      console.log(`  output:  ${plan.outDir}`);
      console.log(`  check:   ${plan.checkBeforeCommit ? "verify staged media before atomic commit" : "skipped (pass --check to verify before commit)"}`);
      for (const item of plan.shots) {
        console.log(`  - ${item.id} (${item.city}, ${item.frames} frames, hold ${item.timing.holdMs}ms, dissolve ${item.timing.dissolveMs}ms, tail ${item.timing.tailMs}ms)`);
      }
    }
    return;
  }

  const preview = cli.mode === "preview";
  const site = await serveDist(cli.port);
  const results: Record<string, unknown>[] = [];
  const quintets: ContactQuintet[] = [];
  let motionStripPaths: string[] = [];
  try {
    for (const shot of shots) {
      console.log("Opening", shot.id);
      const { report, quintet, motionStrip } = await captureShot(site.origin, shot, {
        preview,
        check: cli.check,
        outDir: cli.outDir,
        scratchDir: cli.scratchDir,
      });
      results.push(report);
      if (quintet) quintets.push(quintet);
      if (motionStrip?.length) motionStripPaths = [...motionStrip];
    }
  } finally {
    await site.close();
  }

  await mkdir(cli.scratchDir, { recursive: true });
  const sheetPath = path.join(cli.scratchDir, preview ? "scout-contact-sheet.png" : "contact-sheet.png");
  await buildContactSheet(quintets, sheetPath);
  console.log("Wrote contact sheet:", sheetPath);
  if (motionStripPaths.length) {
    const stripPath = path.join(cli.scratchDir, "motion-strip.png");
    await buildMotionStrip(motionStripPaths, stripPath);
    console.log("Wrote motion strip:", stripPath);
  }

  if (!preview) {
    const reportPath = path.join(cli.scratchDir, "media-report.json");
    await writeFile(reportPath, JSON.stringify(results, null, 2) + "\n", "utf8");
    console.log("Wrote media report:", reportPath);
  }
}

await main();
