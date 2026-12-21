// Repeatable headless capture, preview, validation and atomic batch staging script for the landing slideshow.
// Usage:
//   node --conditions=noopolis-source packages/builder/scripts/capture-landing-media.ts [flags]
//   Flags: --list | --validate | --dry-run | --preview | --scout | --check | --examples | --json
//          --shot=<id1,id2> | --scratch=<dir> | --out=<dir> | --port=<port>
import { execFile } from "node:child_process";
import { copyFile, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { assertFreshBuilderBuild, resolveBuilderDist } from "./builder-freshness.ts";
import { encodeStillAvifAndWebp } from "./capture-helpers.ts";
import { launchChrome } from "./chrome-driver.ts";
import {
  applyCameraPose,
  captureSimulationStep,
  openShotPage,
  paintCaptureFrame,
  readPageStats,
  readyTick,
} from "./landing-capture-page.ts";
import { buildContactSheet, buildMotionStrip, type ContactQuintet } from "./landing-contact-sheet.ts";
import {
  commitStagedCaptureBatch,
  parseCaptureCliArgs,
  stageShotOutputDir,
  type StagedArtifactCommit,
} from "./landing-media-stage.ts";
import {
  assertValidLandingShots,
  cameraPath,
  formatClockMinute,
  formatLandingShotTable,
  LANDING_EXAMPLE_SHOTS,
  landingShotCatalog,
  resolveLandingClocks,
  resolveLandingTiming,
  sampleShotFrameClocks,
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
  "  --list                 Print the shot list, coordinates, clocks and timings without launching Chrome.",
  "  --validate             Validate the shot list and any --shot filter without launching Chrome.",
  "  --dry-run              Validate and print the exact capture/staging plan without touching output.",
  "  --preview (or --scout) Capture a 5-frame contact sheet into <scratch>/preview only; never touches production media or prior traces.",
  "  (default)              Capture, encode and verify all selected shots in an isolated pending batch, then commit atomically.",
  "",
  "Options:",
  "  --shot=<id1,id2>       Filter by one or more shot IDs (repeatable; fails on any typo).",
  "  --examples             Include runnable example shots (such as berlin-friedrichstrasse-dusk-rain).",
  "  --check                Verify staged media with check-landing-media.ts before committing to --out.",
  "  --scratch=<dir>        Scratch root for previews, pending batches, traces and reports (default: .local/landing-capture).",
  "  --out=<dir>            Production media output directory (default: website/public/landing).",
  "  --port=<port>          Loopback port for serving the builder dist (default: 55961; respects NOOPOLIS_DIST).",
  "  --json                 Emit JSON output for --list or --dry-run.",
].join("\n");

interface StagedShotResult {
  readonly shotId: string;
  readonly stagingDir?: string;
  readonly trafficTracePath?: string;
  readonly report: Record<string, unknown>;
  readonly quintet?: ContactQuintet;
  readonly motionStrip?: readonly string[];
}

async function verifyStagedShot(
  stagingDir: string,
  traceDir: string,
  shotId: string,
  includeExamples: boolean,
): Promise<void> {
  const { stdout, stderr } = await execFileAsync(process.execPath, [
    "--conditions=noopolis-source",
    checkScriptPath,
    ...(includeExamples ? ["--examples"] : []),
    `--media=${stagingDir}`,
    `--scratch=${traceDir}`,
    `--shot=${shotId}`,
  ]);
  if (stdout.trim()) console.log(stdout.trim());
  if (stderr.trim()) console.error(stderr.trim());
}

async function captureShot(
  origin: string,
  shot: LandingShot,
  opts: { preview: boolean; check: boolean; includeExamples: boolean; runDir: string },
): Promise<StagedShotResult> {
  const browser = await launchChrome();
  try {
    const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });
    await openShotPage(page, origin, shot);

    const startStats = await readPageStats(page);
    const framesDir = path.join(opts.runDir, "frames", shot.id);
    await rm(framesDir, { recursive: true, force: true });
    await mkdir(framesDir, { recursive: true });

    const totalFrames = Math.round(shot.durationSec * shot.fps);
    const motionStripDir = path.join(opts.runDir, "motion-strip");
    const motionStrip: string[] = [];
    if (!opts.preview && shot.id === MOTION_STRIP_SHOT) await mkdir(motionStripDir, { recursive: true });

    const stepMs = Number(await readyTick(page).getAttribute("data-capture-step-ms"));
    if (!(stepMs > 0)) throw Error("Capture simulation tick interval is unavailable.");
    const cdp = await page.context().newCDPSession(page);
    const frameIndices = opts.preview
      ? [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(t * (totalFrames - 1)))
      : Array.from({ length: totalFrames }, (_, index) => index);
    const sample = cameraPath(shot.keyframes);
    const clocks = resolveLandingClocks(shot);
    let sampledTick = 0;
    const needsTrafficTrace = Boolean(shot.lockedCamera || shot.expectIntersectionTraffic || shot.expectTrainStation);
    const traffic = needsTrafficTrace ? new TrafficCapture() : undefined;
    const waypoints: Record<string, unknown>[] = [];

    for (const i of frameIndices) {
      if (!opts.preview && i % (shot.fps * 2) === 0) console.log(shot.id, i, "/", totalFrames);
      const t = i / (totalFrames - 1);
      const tick = (i * 1000) / (shot.fps * stepMs);
      while (sampledTick < Math.ceil(tick)) {
        await captureSimulationStep(page);
        sampledTick++;
      }
      if (!shot.lockedCamera || i === 0) await applyCameraPose(page, sample(t), shot.captureFov);
      const frameClock = sampleShotFrameClocks(shot, t);
      await paintCaptureFrame(page, tick - sampledTick + 1, frameClock.daylightMinute, {
        ...(frameClock.weather ? { weather: frameClock.weather, weatherSnap: true } : {}),
        ...(frameClock.weatherTimeSec !== undefined ? { rainTime: frameClock.weatherTimeSec } : {}),
        ...(frameClock.weatherSpeed !== undefined ? { weatherSpeed: frameClock.weatherSpeed } : {}),
        ...(frameClock.cloudState ? { cloudState: frameClock.cloudState } : {}),
      });
      const framePath = path.join(framesDir, `frame-${String(i).padStart(4, "0")}.png`);
      const { data } = await screenshot(cdp);
      await writeFile(framePath, Buffer.from(data, "base64"));
      await traffic?.sample(page, cdp, i, totalFrames - 1, data, !!shot.expectTrainStation);
      if (opts.preview) {
        const waypointStats = await readPageStats(page);
        waypoints.push({
          frame: i,
          t: Math.round(t * 1000) / 1000,
          requestedClock: formatClockMinute(frameClock.daylightMinute),
          requestedWeather: frameClock.weather,
          renderer: waypointStats,
          file: framePath,
        });
      }
      if (!opts.preview && shot.id === MOTION_STRIP_SHOT && i < MOTION_STRIP_FRAMES) {
        const stripPath = path.join(motionStripDir, `frame-${String(i).padStart(2, "0")}.png`);
        await copyFile(framePath, stripPath);
        motionStrip.push(stripPath);
      }
    }

    const endStats = await readPageStats(page);
    const trafficTracePath = traffic ? path.join(opts.runDir, `${shot.id}-traffic.jsonl`) : undefined;
    if (traffic && trafficTracePath) await traffic.write(trafficTracePath);

    if (opts.preview) {
      console.log("[preview]", shot.id, { stepMs, clocks, start: startStats, end: endStats });
      const p = frameIndices.map((i) => path.join(framesDir, `frame-${String(i).padStart(4, "0")}.png`));
      return {
        shotId: shot.id,
        report: { id: shot.id, mode: "preview", stepMs, clocks, start: startStats, end: endStats, waypoints },
        quintet: { id: shot.id, frames: [p[0]!, p[1]!, p[2]!, p[3]!, p[4]!] },
      };
    }

    const stagingDir = await stageShotOutputDir(opts.runDir, shot.id);
    const posterSizes = await encodeStillAvifAndWebp(path.join(framesDir, "frame-0000.png"), stagingDir, shot.id);
    const videoSizes = await encodeFlyover(framesDir, stagingDir, shot);
    if (opts.check) await verifyStagedShot(stagingDir, opts.runDir, shot.id, opts.includeExamples);

    const previewDir = path.join(opts.runDir, "quintets");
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
      shotId: shot.id,
      stagingDir,
      ...(trafficTracePath ? { trafficTracePath } : {}),
      report: { id: shot.id, kind: shot.kind, clocks, start: startStats, end: endStats, ...posterSizes, ...videoSizes },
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

  const catalog = landingShotCatalog(cli.includeExamples);
  assertValidLandingShots(catalog);
  const shots = selectLandingShots(catalog, cli.shotIds);
  const exampleIdSet = new Set(LANDING_EXAMPLE_SHOTS.map((shot) => shot.id));
  const selectedExamples = shots.filter((shot) => exampleIdSet.has(shot.id));
  if (cli.mode === "record" && selectedExamples.length > 0 && path.resolve(cli.outDir) === path.resolve(defaultOutDir)) {
    throw Error(
      `Example shot(s) (${selectedExamples.map((s) => s.id).join(", ")}) cannot be recorded into production ${defaultOutDir}. `
      + "Pass an isolated --out=<dir>.",
    );
  }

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
        clocks: resolveLandingClocks(shot),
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
    console.log(`Validated ${shots.length} of ${catalog.length} landing shot(s): OK`);
    return;
  }

  if (cli.mode === "dry-run") {
    const plan = {
      mode: "dry-run",
      includeExamples: cli.includeExamples,
      outDir: cli.outDir,
      scratchDir: cli.scratchDir,
      pendingRoot: path.join(cli.scratchDir, "pending"),
      previewRoot: path.join(cli.scratchDir, "preview"),
      port: cli.port,
      checkBeforeCommit: cli.check,
      shots: shots.map((shot) => ({
        id: shot.id,
        city: shot.city,
        frames: Math.round(shot.durationSec * shot.fps),
        timing: resolveLandingTiming(shot),
        clocks: resolveLandingClocks(shot),
        lockedCamera: Boolean(shot.lockedCamera),
        outputs: ["avif", "webp", "webm", "mp4"].map((ext) => path.join(cli.outDir, `${shot.id}.${ext}`)),
      })),
    };
    if (cli.json) {
      console.log(JSON.stringify(plan, null, 2));
    } else {
      console.log(`[dry-run] ${shots.length} shot(s) validated; no browser launched and no files written.`);
      console.log(`  pending: ${plan.pendingRoot}`);
      console.log(`  preview: ${plan.previewRoot}`);
      console.log(`  output:  ${plan.outDir}`);
      console.log(`  check:   ${plan.checkBeforeCommit ? "verify all staged shots before atomic batch commit" : "skipped (pass --check to verify before commit)"}`);
      for (const item of plan.shots) {
        const startClock = formatClockMinute(item.clocks.daylightStartMinute);
        const endClock = formatClockMinute(item.clocks.daylightStartMinute + item.clocks.daylightSweepMinutes);
        console.log(
          `  - ${item.id} (${item.city}, ${item.frames} frames, sim ${item.clocks.simulationSpeed}x, `
          + `light ${startClock}->${endClock}, wx ${item.clocks.weatherSpeed}x, hold ${item.timing.holdMs}ms, dissolve ${item.timing.dissolveMs}ms)`,
        );
      }
    }
    return;
  }

  assertFreshBuilderBuild(resolveBuilderDist("NOOPOLIS_DIST"));

  const preview = cli.mode === "preview";
  const runDir = preview
    ? path.join(cli.scratchDir, "preview")
    : path.join(cli.scratchDir, "pending", `run-${process.pid}-${Date.now()}`);
  await mkdir(runDir, { recursive: true });

  const site = await serveDist(cli.port);
  const completed: StagedShotResult[] = [];
  const quintets: ContactQuintet[] = [];
  let motionStripPaths: string[] = [];
  try {
    for (const shot of shots) {
      console.log("Opening", shot.id);
      const outcome = await captureShot(site.origin, shot, {
        preview,
        check: cli.check,
        includeExamples: cli.includeExamples,
        runDir,
      });
      completed.push(outcome);
      if (outcome.quintet) quintets.push(outcome.quintet);
      if (outcome.motionStrip?.length) motionStripPaths = [...outcome.motionStrip];
    }
  } finally {
    await site.close();
  }

  if (preview) {
    const sheetPath = path.join(runDir, "scout-contact-sheet.png");
    await buildContactSheet(quintets, sheetPath);
    const receiptPath = path.join(runDir, "preview-receipt.json");
    await writeFile(receiptPath, JSON.stringify(completed.map((c) => c.report), null, 2) + "\n", "utf8");
    console.log("Wrote contact sheet:", sheetPath);
    console.log("Wrote preview receipt:", receiptPath);
    return;
  }

  // Stage contact sheet, optional motion strip and media report inside runDir before promoting anything.
  const stagedArtifacts: StagedArtifactCommit[] = [];
  for (const item of completed) {
    if (item.trafficTracePath) {
      stagedArtifacts.push({ srcPath: item.trafficTracePath, destName: `${item.shotId}-traffic.jsonl` });
    }
  }
  const stagedSheet = path.join(runDir, "contact-sheet.png");
  await buildContactSheet(quintets, stagedSheet);
  stagedArtifacts.push({ srcPath: stagedSheet, destName: "contact-sheet.png" });
  if (motionStripPaths.length) {
    const stagedStrip = path.join(runDir, "motion-strip.png");
    await buildMotionStrip(motionStripPaths, stagedStrip);
    stagedArtifacts.push({ srcPath: stagedStrip, destName: "motion-strip.png" });
  }
  const stagedReport = path.join(runDir, "media-report.json");
  await writeFile(stagedReport, JSON.stringify(completed.map((c) => c.report), null, 2) + "\n", "utf8");
  stagedArtifacts.push({ srcPath: stagedReport, destName: "media-report.json" });

  // Promote all shot media plus traces, contact sheet and report as one atomic batch with full rollback.
  const stagedBatch = completed.map((item) => {
    if (!item.stagingDir) throw Error(`Missing staging directory for ${item.shotId}`);
    return { stagingDir: item.stagingDir, shotId: item.shotId };
  });
  await commitStagedCaptureBatch(stagedBatch, cli.outDir, stagedArtifacts, cli.scratchDir);
  console.log("Wrote contact sheet:", path.join(cli.scratchDir, "contact-sheet.png"));
  if (motionStripPaths.length) console.log("Wrote motion strip:", path.join(cli.scratchDir, "motion-strip.png"));
  console.log("Wrote media report:", path.join(cli.scratchDir, "media-report.json"));
  await rm(runDir, { recursive: true, force: true });
}

await main();
