// Repeatable headless capture and encoding script for the landing page slideshow.
// Usage:
//   node --conditions=noopolis-source packages/builder/scripts/capture-landing-media.ts [--scout] [--shot=<id>] [--scratch=<dir>]
import { execFile } from "node:child_process";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type { Page } from "playwright-core";
import { emptyWorkspace, type Society } from "@noopolis/model";
import {
  amsterdamSociety,
  athensSociety,
  berlinSociety,
  florenceSociety,
  parisSociety,
  romeSociety,
} from "../src/simulation/catalog/index.ts";
import { encodeStillAvifAndWebp, waitFrames } from "./capture-helpers.ts";
import { launchChrome } from "./chrome-driver.ts";
import {
  LANDING_SHOTS,
  sampleCameraPath,
  type CameraSample,
  type LandingCityId,
  type LandingShot,
} from "./landing-shots.ts";
import { serveDist } from "./static-site-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

const execFileAsync = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../../..");
const defaultOutDir = path.join(repoRoot, "website/public/landing");
const defaultScratchDir = path.join(os.tmpdir(), "noopolis-landing-capture");
const CAPTURE_PORT = 55961;
const WIDTH = 1920;
const HEIGHT = 1080;
const MAX_VIDEO_BYTES = 1_500_000;
const STREET_TICK_MS = 5000;

const CAPTURE_CSS = `
html[data-capture-clean] .topbar,
html[data-capture-clean] .rail,
html[data-capture-clean] .workspace-sidebar,
html[data-capture-clean] .outline-panel,
html[data-capture-clean] .inspector,
html[data-capture-clean] .world-hud,
html[data-capture-clean] .view-dock,
html[data-capture-clean] .stage-tools,
html[data-capture-clean] .stage-bottom,
html[data-capture-clean] .add-wrap,
html[data-capture-clean] .orbit-nodes,
html[data-capture-clean] .orbit-pages,
html[data-capture-clean] .city-minimap,
html[data-capture-clean] .map-credit,
html[data-capture-clean] .load-progress,
html[data-capture-clean] .city-route-warning,
html[data-capture-clean] .street-tooltip,
html[data-capture-clean] .traffic-jump-banner,
html[data-capture-clean] .traffic-legend-card,
html[data-capture-clean] .traffic-hotspots-layer,
html[data-capture-clean] #toast,
html[data-capture-clean] #dialog {
  display: none !important;
  visibility: hidden !important;
}
html[data-capture-clean] .live-mount {
  opacity: 0 !important;
  pointer-events: none !important;
}
html[data-capture-clean] .shell,
html[data-capture-clean] .map-panel,
html[data-capture-clean] .map-stage,
html[data-capture-clean] .orbit-pane,
html[data-capture-clean] .orbit-space {
  position: fixed !important;
  inset: 0 !important;
  width: 100vw !important;
  height: 100vh !important;
  margin: 0 !important;
  padding: 0 !important;
  border: 0 !important;
  border-radius: 0 !important;
  overflow: hidden !important;
}
`;

function societyForCity(city: LandingCityId, shot: LandingShot): Society {
  const builders: Record<LandingCityId, () => Society> = {
    berlin: berlinSociety,
    amsterdam: amsterdamSociety,
    paris: parisSociety,
    florence: florenceSociety,
    rome: romeSociety,
    athens: athensSociety,
  };
  const project = builders[city]();
  project.liveSession = {
    ...project.liveSession,
    seed: shot.seed,
    speed: shot.speed,
  };
  project.liveWeather = { ...shot.weather };
  return project;
}

async function applyCameraPose(page: Page, pose: CameraSample): Promise<void> {
  await page.evaluate((p) => {
    window.dispatchEvent(new CustomEvent("noopolis:camera-pose", {
      detail: {
        cityAnchor: [...p.anchor],
        yaw: p.yaw,
        tilt: p.tilt,
        zoom: p.zoom,
        orbitPan: { x: 0, y: 0 },
      },
    }));
  }, pose);
}

async function waitTilesSettled(page: Page, maxFrames = 60): Promise<void> {
  for (let i = 0; i < maxFrames; i++) {
    const pending = await page.evaluate(() => {
      const val = document.querySelector<HTMLElement>(".orbit-pane")?.dataset["mapTilesPending"];
      return val === undefined ? 0 : Number(val);
    });
    if (pending === 0 && i >= 2) break;
    await waitFrames(page, 2);
  }
}

async function prewarmFlightPath(page: Page, shot: LandingShot): Promise<void> {
  const steps = 8;
  for (let i = steps; i >= 0; i--) {
    await applyCameraPose(page, sampleCameraPath(shot.keyframes, i / steps));
    await waitTilesSettled(page, 25);
  }
  await applyCameraPose(page, sampleCameraPath(shot.keyframes, 0));
  await waitTilesSettled(page, 30);
}

async function setCleanChrome(page: Page, clean: boolean): Promise<void> {
  await page.evaluate((on) => {
    if (on) document.documentElement.setAttribute("data-capture-clean", "1");
    else document.documentElement.removeAttribute("data-capture-clean");
  }, clean);
}

async function setLivePlaybackRunning(page: Page, running: boolean): Promise<void> {
  await page.evaluate((on) => {
    window.dispatchEvent(new CustomEvent("noopolis:live-playback", {
      detail: { action: on ? "resume-from-edit" : "pause-for-edit" },
    }));
  }, running);
}

async function seekClockToTime(page: Page, targetTime: string): Promise<void> {
  await setLivePlaybackRunning(page, false);
  await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached", timeout: 30000 }).catch(() => {});
  await setCleanChrome(page, false);
  const activityBtn = page.getByRole("button", { name: "Show session activity" });
  await activityBtn.click();
  const timeInput = page.locator(".activity-time-input");
  await timeInput.waitFor({ timeout: 15000 });
  await timeInput.fill(targetTime);
  await page.locator(".activity-jump-btn").click();
  const [th = 8, tm = 0] = targetTime.split(":").map(Number);
  const targetMinutes = th * 60 + tm;
  await page.waitForFunction(
    (wantMin) => {
      const dock = document.querySelector<HTMLElement>(".live-dock");
      if (dock?.getAttribute("aria-busy") !== "false") return false;
      const match = /(\d{2}):(\d{2})/.exec(dock.querySelector(".live-time")?.textContent ?? "");
      if (!match) return false;
      const curMin = Number(match[1]) * 60 + Number(match[2]);
      const diff = Math.min(Math.abs(curMin - wantMin), 1440 - Math.abs(curMin - wantMin));
      return diff <= 12;
    },
    targetMinutes,
    { timeout: 120000, polling: 150 },
  );
  await activityBtn.click();
  await setCleanChrome(page, true);
  await setLivePlaybackRunning(page, true);
}

async function openShotPage(page: Page, origin: string, shot: LandingShot): Promise<void> {
  const project = societyForCity(shot.city, shot);
  const startPose = sampleCameraPath(shot.keyframes, 0);
  const viewKey = "noopolis.view.v2." + project.id;
  const viewState = {
    view: "3d",
    cityVersion: 2,
    canvasLayout: 2,
    focus: project.id,
    selected: project.rootGroupId || project.id,
    cityAnchor: [...startPose.anchor],
    yaw: startPose.yaw,
    tilt: startPose.tilt,
    zoom: startPose.zoom,
    orbitPan: { x: 0, y: 0 },
    outline: false,
    inspectorOpen: false,
    cityTourSeen: true,
  };
  await page.addInitScript(
    ({ key, value }) => {
      sessionStorage.setItem(key, value);
    },
    { key: viewKey, value: JSON.stringify(viewState) },
  );

  const url = `${origin}canvas/?project=${encodeURIComponent(project.id)}&quality=high#world`;
  await openWithWorkspace(page, url, { ...emptyWorkspace(), active: project.id, societies: [project] });
  await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 60000 });
  await page.locator(".load-progress").waitFor({ state: "detached", timeout: 60000 }).catch(() => {});
  await setLivePlaybackRunning(page, false);
  await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached", timeout: 60000 });

  await page.addStyleTag({ content: CAPTURE_CSS });
  await seekClockToTime(page, shot.targetTime);
  await setLivePlaybackRunning(page, false);

  await prewarmFlightPath(page, shot);
  await setLivePlaybackRunning(page, true);

  const arrivedTick = await page.evaluate(() => Number(document.querySelector<HTMLElement>(".orbit-pane")?.dataset["liveTick"] ?? 0));
  await page.waitForFunction(
    (minTick) => Number(document.querySelector<HTMLElement>(".orbit-pane")?.dataset["liveTick"] ?? 0) >= minTick,
    arrivedTick + shot.settleTicks,
    { timeout: 60000, polling: 100 },
  );
  await waitFrames(page, 12);
}

async function advanceVirtualFrame(page: Page, frameMs: number, speed: number): Promise<void> {
  const stepMs = STREET_TICK_MS / Math.max(1, speed);
  const subStep = Math.max(3, Math.min(frameMs, stepMs * 0.85));
  let remaining = frameMs;
  while (remaining > 0.25) {
    const chunk = Math.min(remaining, subStep);
    await page.clock.runFor(Math.max(1, Math.round(chunk)));
    await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached", timeout: 15000 }).catch(() => {});
    remaining -= chunk;
  }
  await page.clock.runFor(1);
}

async function readPageStats(page: Page): Promise<Record<string, string | undefined>> {
  return page.evaluate(() => {
    const pane = document.querySelector<HTMLElement>(".orbit-pane");
    const dock = document.querySelector<HTMLElement>(".live-dock");
    return {
      time: dock?.querySelector(".live-time")?.textContent?.trim(),
      sky: dock?.querySelector(".live-sky")?.textContent?.trim(),
      tick: pane?.dataset["liveTick"],
      walkers: pane?.dataset["drawnWalkers"],
      vehicles: pane?.dataset["liveVehicles"],
      driving: pane?.dataset["liveCarsDriving"],
      trams: pane?.dataset["liveTrams"],
      trains: pane?.dataset["liveTrains"],
      buses: pane?.dataset["liveBuses"],
      tilesPending: pane?.dataset["mapTilesPending"],
    };
  });
}

async function encodeFlyover(
  framesDir: string,
  outDir: string,
  shot: LandingShot,
): Promise<{ webmBytes: number; mp4Bytes: number }> {
  const webmPath = path.join(outDir, `${shot.id}.webm`);
  const mp4Path = path.join(outDir, `${shot.id}.mp4`);
  const pattern = path.join(framesDir, "frame-%04d.png");

  let av1Crf = shot.av1Crf ?? 40;
  for (let attempt = 0; attempt < 6; attempt++) {
    await execFileAsync("ffmpeg", [
      "-y", "-framerate", String(shot.fps), "-i", pattern, "-pix_fmt", "yuv420p",
      "-c:v", "libsvtav1", "-crf", String(av1Crf), "-preset", "6", "-g", String(shot.fps * 2), "-an", webmPath,
    ]);
    if ((await stat(webmPath)).size <= MAX_VIDEO_BYTES) break;
    av1Crf += 4;
  }

  let h264Crf = shot.h264Crf ?? 28;
  for (let attempt = 0; attempt < 6; attempt++) {
    await execFileAsync("ffmpeg", [
      "-y", "-framerate", String(shot.fps), "-i", pattern, "-pix_fmt", "yuv420p",
      "-c:v", "libx264", "-profile:v", "high", "-level", "4.1", "-crf", String(h264Crf),
      "-preset", "slow", "-g", String(shot.fps * 2), "-movflags", "+faststart", "-an", mp4Path,
    ]);
    if ((await stat(mp4Path)).size <= MAX_VIDEO_BYTES) break;
    h264Crf += 2;
  }

  const [webmStat, mp4Stat] = await Promise.all([stat(webmPath), stat(mp4Path)]);
  return { webmBytes: webmStat.size, mp4Bytes: mp4Stat.size };
}

function addMinutesToTime(hhmm: string, deltaMin: number): string {
  const [h = 8, m = 0] = hhmm.split(":").map(Number);
  const total = (((h * 60 + m + Math.round(deltaMin)) % 1440) + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

async function buildContactSheet(triplets: readonly { id: string; frames: readonly [string, string, string] }[], outPng: string): Promise<void> {
  if (!triplets.length) return;
  const labels = ["0%", "50%", "100%"] as const;
  const rowsHtml: string[] = [];
  for (const t of triplets) {
    const cells: string[] = [];
    for (let c = 0; c < 3; c++) {
      const b64 = (await readFile(t.frames[c]!)).toString("base64");
      cells.push(`<figure class="cell"><img src="data:image/png;base64,${b64}" /><figcaption>${t.id} &middot; ${labels[c]}</figcaption></figure>`);
    }
    rowsHtml.push(`<div class="row">${cells.join("")}</div>`);
  }
  const cellW = 600, cellH = 338, gap = 8, pad = 12;
  const totalW = pad * 2 + cellW * 3 + gap * 2;
  const totalH = pad * 2 + triplets.length * (cellH + 24) + Math.max(0, triplets.length - 1) * gap;
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { background: #121318; color: #f2f3f6; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; padding: ${pad}px; width: ${totalW}px; }
    .row { display: grid; grid-template-columns: repeat(3, ${cellW}px); gap: ${gap}px; margin-bottom: ${gap}px; }
    .row:last-child { margin-bottom: 0; }
    .cell { background: #1a1c24; border-radius: 4px; overflow: hidden; }
    .cell img { display: block; width: ${cellW}px; height: ${cellH}px; object-fit: cover; }
    .cell figcaption { height: 24px; line-height: 24px; padding: 0 8px; font-size: 13px; font-weight: 600; color: #e5e7ef; }
  </style></head><body>${rowsHtml.join("")}</body></html>`;

  const browser = await launchChrome();
  try {
    const page = await browser.newPage({ viewport: { width: totalW, height: totalH }, deviceScaleFactor: 1 });
    await page.setContent(html, { waitUntil: "load" });
    await page.screenshot({ path: outPng, type: "png", fullPage: true });
  } finally {
    await browser.close();
  }
}

async function captureShot(
  origin: string,
  shot: LandingShot,
  opts: { scout: boolean; outDir: string; scratchDir: string },
): Promise<{ report: Record<string, unknown>; triplet?: { id: string; frames: readonly [string, string, string] } }> {
  const browser = await launchChrome();
  try {
    const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });
    await page.clock.install();
    await openShotPage(page, origin, shot);

    const startStats = await readPageStats(page);

    if (opts.scout) {
      const scoutDir = path.join(opts.scratchDir, "scout");
      await mkdir(scoutDir, { recursive: true });
      const p0 = path.join(scoutDir, `${shot.id}-000.png`);
      const p50 = path.join(scoutDir, `${shot.id}-050.png`);
      const p100 = path.join(scoutDir, `${shot.id}-100.png`);

      await applyCameraPose(page, sampleCameraPath(shot.keyframes, 0));
      await waitTilesSettled(page, 20);
      await page.screenshot({ path: p0, type: "png" });

      const totalSimMin = (shot.durationSec * shot.speed) / 60;
      const captureAt = async (frac: number, outPng: string) => {
        await seekClockToTime(page, addMinutesToTime(shot.targetTime, totalSimMin * frac));
        const baseTick = await page.evaluate(() => Number(document.querySelector<HTMLElement>(".orbit-pane")?.dataset["liveTick"] ?? 0));
        await page.waitForFunction(
          (minTick) => Number(document.querySelector<HTMLElement>(".orbit-pane")?.dataset["liveTick"] ?? 0) >= minTick,
          baseTick + 3,
          { timeout: 30000, polling: 100 },
        ).catch(() => {});
        await setLivePlaybackRunning(page, false);
        await applyCameraPose(page, sampleCameraPath(shot.keyframes, frac));
        await waitTilesSettled(page, 20);
        await waitFrames(page, 8);
        const st = await readPageStats(page);
        await page.screenshot({ path: outPng, type: "png" });
        return st;
      };
      const midStats = await captureAt(0.5, p50);
      const endStats = await captureAt(1, p100);
      console.log(`[scout] ${shot.id}:`, { start: startStats, mid: midStats, end: endStats });
      return {
        report: { id: shot.id, start: startStats, mid: midStats, end: endStats, frames: [p0, p50, p100] },
        triplet: { id: shot.id, frames: [p0, p50, p100] },
      };
    }

    await mkdir(opts.outDir, { recursive: true });
    const framesDir = path.join(opts.scratchDir, "frames", shot.id);
    await rm(framesDir, { recursive: true, force: true });
    await mkdir(framesDir, { recursive: true });

    const totalFrames = Math.round(shot.durationSec * shot.fps);
    const frameMs = 1000 / shot.fps;
    const now = await page.evaluate(() => Date.now() + 1000);
    await page.clock.pauseAt(now);
    await applyCameraPose(page, sampleCameraPath(shot.keyframes, 0));

    for (let i = 0; i < totalFrames; i++) {
      const t = totalFrames > 1 ? i / (totalFrames - 1) : 0;
      if (i > 0) {
        await advanceVirtualFrame(page, frameMs, shot.speed);
        await applyCameraPose(page, sampleCameraPath(shot.keyframes, t));
        await page.clock.runFor(1);
      }
      await page.screenshot({ path: path.join(framesDir, `frame-${String(i).padStart(4, "0")}.png`), type: "png" });
    }
    const endStats = await readPageStats(page);

    const posterSizes = await encodeStillAvifAndWebp(path.join(framesDir, "frame-0000.png"), opts.outDir, shot.id);
    const videoSizes = await encodeFlyover(framesDir, opts.outDir, shot);

    const previewDir = path.join(opts.scratchDir, "triplets");
    await mkdir(previewDir, { recursive: true });
    const t0 = path.join(previewDir, `${shot.id}-000.png`);
    const t50 = path.join(previewDir, `${shot.id}-050.png`);
    const t100 = path.join(previewDir, `${shot.id}-100.png`);
    await execFileAsync("cp", [path.join(framesDir, "frame-0000.png"), t0]);
    await execFileAsync("cp", [path.join(framesDir, `frame-${String(Math.floor(totalFrames / 2)).padStart(4, "0")}.png`), t50]);
    await execFileAsync("cp", [path.join(framesDir, `frame-${String(totalFrames - 1).padStart(4, "0")}.png`), t100]);

    await rm(framesDir, { recursive: true, force: true });
    console.log(`[video] ${shot.id}:`, { start: startStats, end: endStats }, { ...posterSizes, ...videoSizes });
    return {
      report: { id: shot.id, kind: shot.kind, start: startStats, end: endStats, ...posterSizes, ...videoSizes },
      triplet: { id: shot.id, frames: [t0, t50, t100] },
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

  const site = await serveDist(CAPTURE_PORT);
  const results: Record<string, unknown>[] = [];
  const triplets: { id: string; frames: readonly [string, string, string] }[] = [];
  try {
    for (const shot of shots) {
      const { report, triplet } = await captureShot(site.origin, shot, { scout, outDir: defaultOutDir, scratchDir });
      results.push(report);
      if (triplet) triplets.push(triplet);
    }
  } finally {
    await site.close();
  }

  await mkdir(scratchDir, { recursive: true });
  const sheetPath = path.join(scratchDir, scout ? "scout-contact-sheet.png" : "contact-sheet.png");
  await buildContactSheet(triplets, sheetPath);
  console.log("Wrote contact sheet:", sheetPath);

  if (!scout) {
    const reportPath = path.join(scratchDir, "media-report.json");
    await writeFile(reportPath, JSON.stringify(results, null, 2) + "\n", "utf8");
    console.log("Wrote media report:", reportPath);
  }
}

await main();
