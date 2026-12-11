// Repeatable headless capture and encoding script for the landing page slideshow.
// Usage:
//   node --conditions=noopolis-source packages/builder/scripts/capture-landing-media.ts [--scout] [--shot=<id>] [--scratch=<dir>]
import { copyFile, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { encodeStillAvifAndWebp } from "./capture-helpers.ts";
import { launchChrome } from "./chrome-driver.ts";
import { applyCameraPose, captureSimulationStep, openShotPage, paintCaptureFrame, parseClockMinutes, readPageStats, readyTick } from "./landing-capture-page.ts";
import { LANDING_SHOTS, cameraPath, type LandingShot } from "./landing-shots.ts";
import { buildContactSheet, buildMotionStrip, type ContactQuintet } from "./landing-contact-sheet.ts";
import { screenshot, TrafficCapture } from "./landing-traffic-capture.ts";
import { encodeFlyover } from "./landing-video.ts";
import { serveDist } from "./static-site-driver.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../../..");
const defaultOutDir = path.join(repoRoot, "website/public/landing");
const defaultScratchDir = path.join(repoRoot, ".local/landing-capture");
const CAPTURE_PORT = 55961;
const WIDTH = 1920;
const HEIGHT = 1080;
const MOTION_STRIP_SHOT = "paris-eiffel";
const MOTION_STRIP_FRAMES = 8;

async function captureShot(
  origin: string,
  shot: LandingShot,
  opts: { scout: boolean; outDir: string; scratchDir: string },
): Promise<{ report: Record<string, unknown>; quintet?: ContactQuintet; motionStrip?: readonly string[] }> {
  const browser = await launchChrome();
  try {
    const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });

    await openShotPage(page, origin, shot);

    const startStats = await readPageStats(page);

    await mkdir(opts.outDir, { recursive: true });
    const framesDir = path.join(opts.scratchDir, "frames", shot.id);
    await rm(framesDir, { recursive: true, force: true });
    await mkdir(framesDir, { recursive: true });

    const totalFrames = Math.round(shot.durationSec * shot.fps);
    const startLightMin = parseClockMinutes(shot.targetTime);
    const motionStripDir = path.join(opts.scratchDir, "motion-strip");
    const motionStrip: string[] = [];
    if (shot.id === MOTION_STRIP_SHOT) await mkdir(motionStripDir, { recursive: true });

    const stepMs = Number(await readyTick(page).getAttribute("data-capture-step-ms"));
    if (!(stepMs > 0)) throw Error("Capture simulation tick interval is unavailable.");
    const cdp = await page.context().newCDPSession(page);
    const frameIndices = opts.scout ? [0, 0.25, 0.5, 0.75, 1].map(t => Math.round(t * (totalFrames - 1)))
      : Array.from({ length: totalFrames }, (_, index) => index);
    const sample = cameraPath(shot.keyframes);
    let sampledTick = 0;
    const traffic = shot.lockedCamera ? new TrafficCapture() : undefined;
    for (const i of frameIndices) {
      if (!opts.scout && i % (shot.fps * 2) === 0) console.log(shot.id, i, "/", totalFrames);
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
      if (!opts.scout && shot.id === MOTION_STRIP_SHOT && i < MOTION_STRIP_FRAMES) {
        const stripPath = path.join(motionStripDir, `frame-${String(i).padStart(2, "0")}.png`);
        await copyFile(framePath, stripPath);
        motionStrip.push(stripPath);
      }
    }
    const endStats = await readPageStats(page);
    await traffic?.write(path.join(opts.scratchDir, `${shot.id}-traffic.jsonl`));

    if (opts.scout) {
      console.log("[scout]", shot.id, { stepMs, start: startStats, end: endStats });
      const p = frameIndices.map(i => path.join(framesDir, `frame-${String(i).padStart(4, "0")}.png`));
      return { report: { id: shot.id }, quintet: { id: shot.id, frames: [p[0]!, p[1]!, p[2]!, p[3]!, p[4]!] } };
    }
    const posterSizes = await encodeStillAvifAndWebp(path.join(framesDir, "frame-0000.png"), opts.outDir, shot.id);
    const videoSizes = await encodeFlyover(framesDir, opts.outDir, shot);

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
  const args = process.argv.slice(2);
  const scout = args.includes("--scout");
  const shotFilter = args.find((a) => a.startsWith("--shot="))?.slice("--shot=".length);
  const scratchArg = args.find((a) => a.startsWith("--scratch="))?.slice("--scratch=".length);
  const scratchDir = scratchArg ? path.resolve(scratchArg) : defaultScratchDir;
  const shotIds = shotFilter ? new Set(shotFilter.split(",").map((s) => s.trim()).filter(Boolean)) : null;
  const shots = shotIds ? LANDING_SHOTS.filter((s) => shotIds.has(s.id)) : LANDING_SHOTS;
  if (!shots.length) throw Error(`Unknown shot: ${shotFilter}`);

  const port = Number(args.find(a => a.startsWith("--port="))?.slice(7) ?? CAPTURE_PORT);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error("Use a free landing capture port above 1023.");
  const site = await serveDist(port);
  const results: Record<string, unknown>[] = [];
  const quintets: ContactQuintet[] = [];
  let motionStripPaths: string[] = [];
  try {
    for (const shot of shots) {
      console.log("Opening", shot.id);
      const { report, quintet, motionStrip } = await captureShot(site.origin, shot, { scout, outDir: defaultOutDir, scratchDir });
      results.push(report);
      if (quintet) quintets.push(quintet);
      if (motionStrip?.length) motionStripPaths = [...motionStrip];
    }
  } finally {
    await site.close();
  }

  await mkdir(scratchDir, { recursive: true });
  const sheetPath = path.join(scratchDir, scout ? "scout-contact-sheet.png" : "contact-sheet.png");
  await buildContactSheet(quintets, sheetPath);
  console.log("Wrote contact sheet:", sheetPath);
  if (motionStripPaths.length) {
    const stripPath = path.join(scratchDir, "motion-strip.png");
    await buildMotionStrip(motionStripPaths, stripPath);
    console.log("Wrote motion strip:", stripPath);
  }

  if (!scout) {
    const reportPath = path.join(scratchDir, "media-report.json");
    await writeFile(reportPath, JSON.stringify(results, null, 2) + "\n", "utf8");
    console.log("Wrote media report:", reportPath);
  }
}

await main();
