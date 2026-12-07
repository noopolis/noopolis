// Repeatable headless cover capture script for preset chooser and Library cards.
// Usage:
//   node --conditions=noopolis-source packages/builder/scripts/capture-preset-covers.ts [--shot=<id,id2>]
// CAPTURE_PORT=<port> serves the build on another port.
import { mkdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { registryDocument } from "../src/simulation/catalog/index.ts";
import { encodeCoverAvif, openWorldForCapture, readCaptureStats } from "./capture-helpers.ts";
import { launchChrome } from "./chrome-driver.ts";
import { COVER_SHOTS, type CoverShot } from "./cover-shots.ts";
import { serveDist } from "./static-site-driver.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(here, "../public/covers");
const CAPTURE_PORT = Number(process.env["CAPTURE_PORT"]) || 56041;
const WIDTH = 720;
const HEIGHT = 450;
const MAX_COVER_BYTES = 40_000;

function projectForShot(shot: CoverShot) {
  const project = registryDocument(shot.ref);
  project.liveSession = {
    ...project.liveSession,
    ...(shot.seed !== undefined ? { seed: shot.seed } : {}),
    ...(shot.speed !== undefined ? { speed: shot.speed } : {}),
  };
  project.liveWeather = { mode: "scripted", pattern: ["sun"], interval: 60, chance: 0 };
  return project;
}

async function captureOne(
  browser: Awaited<ReturnType<typeof launchChrome>>,
  origin: string,
  shot: CoverShot,
  tmpDir: string,
): Promise<{ id: string; bytes: number; maxQ: number; stats: Awaited<ReturnType<typeof readCaptureStats>> }> {
  const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });
  try {
    const project = projectForShot(shot);
    await openWorldForCapture(page, origin, project, {
      ...(shot.camera ? { camera: shot.camera } : {}),
      ...(shot.targetTime ? { targetTime: shot.targetTime } : {}),
      ...(shot.settleTicks !== undefined ? { settleTicks: shot.settleTicks } : {}),
      ...(shot.waitLiveTick !== undefined ? { waitLiveTick: shot.waitLiveTick } : {}),
      waitRenderFrames: shot.targetTime ? 40 : 24,
    });
    const stats = await readCaptureStats(page);
    const pngPath = path.join(tmpDir, `${shot.id}.png`);
    const avifPath = path.join(outDir, `${shot.id}.avif`);
    await page.screenshot({ path: pngPath, type: "png" });
    const { bytes, maxQ } = await encodeCoverAvif(pngPath, avifPath, MAX_COVER_BYTES);
    console.log(`[cover] ${shot.id.padEnd(34)} ${String(bytes).padStart(6)} B (maxQ=${maxQ})`, stats);
    return { id: shot.id, bytes, maxQ, stats };
  } finally {
    await page.close();
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const filterArg = args.find((a) => a.startsWith("--shot="))?.slice("--shot=".length);
  const wanted = filterArg ? new Set(filterArg.split(",").map((s) => s.trim()).filter(Boolean)) : null;
  const shots = wanted ? COVER_SHOTS.filter((s) => wanted.has(s.id)) : COVER_SHOTS;
  if (!shots.length) throw Error(`Unknown shot(s): ${filterArg}`);

  await mkdir(outDir, { recursive: true });
  const tmpDir = path.join(os.tmpdir(), "noopolis-cover-capture-" + process.pid);
  await mkdir(tmpDir, { recursive: true });

  const site = await serveDist(CAPTURE_PORT);
  const browser = await launchChrome();
  try {
    for (const shot of shots) {
      await captureOne(browser, site.origin, shot, tmpDir);
    }
  } finally {
    await browser.close();
    await site.close();
    await rm(tmpDir, { recursive: true, force: true });
  }
}

await main();
