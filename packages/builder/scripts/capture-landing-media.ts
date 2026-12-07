// Repeatable headless capture and encoding script for the landing page slideshow.
// Usage:
//   node --conditions=noopolis-source packages/builder/scripts/capture-landing-media.ts [--scout] [--shot=<id>] [--scratch=<dir>]
import { copyFile, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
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
import { encodeStillAvifAndWebp } from "./capture-helpers.ts";
import { launchChrome } from "./chrome-driver.ts";
import {
  LANDING_SHOTS,
  cameraPath,
  sampleCameraPath,
  type CameraSample,
  type LandingCityId,
  type LandingShot,
} from "./landing-shots.ts";
import { buildContactSheet, buildMotionStrip, type ContactQuintet } from "./landing-contact-sheet.ts";
import { encodeFlyover } from "./landing-video.ts";
import { serveDist } from "./static-site-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../../..");
const defaultOutDir = path.join(repoRoot, "website/public/landing");
const defaultScratchDir = path.join(repoRoot, ".local/landing-capture");
const CAPTURE_PORT = 55961;
const WIDTH = 1920;
const HEIGHT = 1080;
const MOTION_STRIP_SHOT = "paris-eiffel";
const MOTION_STRIP_FRAMES = 8;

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

async function waitTilesSettled(page: Page): Promise<void> {
  await page.waitForFunction(() => document.querySelector(".orbit-pane")?.getAttribute("data-map-tiles-pending") === "0");
}

async function prewarmFlightPath(page: Page, shot: LandingShot): Promise<void> {
  const steps = shot.lockedCamera ? 0 : 8;
  const sample = cameraPath(shot.keyframes);
  for (let i = steps; i >= 0; i--) {
    await applyCameraPose(page, sample(steps ? i / steps : 0));
    await waitTilesSettled(page);
  }
}

async function setCleanChrome(page: Page, clean: boolean): Promise<void> {
  await page.evaluate((on) => {
    if (on) document.documentElement.setAttribute("data-capture-clean", "1");
    else document.documentElement.removeAttribute("data-capture-clean");
  }, clean);
}

async function seekClockToTime(page: Page, targetTime: string): Promise<void> {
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

  const url = `${origin}canvas/?project=${encodeURIComponent(project.id)}&quality=high&capture=landing#world`;
  await openWithWorkspace(page, url, { ...emptyWorkspace(), active: project.id, societies: [project] });
  await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 60000 });
  await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached", timeout: 60000 });

  await page.addStyleTag({ content: CAPTURE_CSS });
  await seekClockToTime(page, shot.targetTime);

  await prewarmFlightPath(page, shot);

  for (let i = 0; i < shot.settleTicks; i++) await captureSimulationStep(page);
}


function parseClockMinutes(hhmm: string): number {
  const [h = 0, m = 0] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

const readyTick = (page: Page) => page.locator("[data-capture-ready-tick]");

async function captureSimulationStep(page: Page): Promise<void> {
  const prior = Number(await readyTick(page).getAttribute("data-capture-ready-tick"));
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("noopolis:capture-step")));
  await page.waitForFunction(
    (tick) => Number(document.querySelector<HTMLElement>("[data-capture-ready-tick]")?.dataset["captureReadyTick"]) === tick,
    prior + 1,
    { timeout: 90000, polling: 20 },
  );
}

async function paintCaptureFrame(page: Page, fraction: number, minute: number): Promise<void> {
  await page.evaluate((detail) => window.dispatchEvent(new CustomEvent("noopolis:capture-frame", { detail })), { fraction, minute });
  await waitTilesSettled(page);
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
    const traffic = [];
    for (const i of frameIndices) {
      if (!opts.scout && i % (shot.fps * 2) === 0) console.log(shot.id, i, "/", totalFrames);
      const t = i / (totalFrames - 1);
      const tick = i * 1000 / (shot.fps * stepMs);
      while (sampledTick < Math.ceil(tick)) {
        await captureSimulationStep(page);
        sampledTick++;
      }
      if (!shot.lockedCamera || i === 0) await applyCameraPose(page, sample(t));
      await paintCaptureFrame(page, tick - sampledTick + 1, startLightMin + t * shot.lightingSweepMinutes);
      const framePath = path.join(framesDir, `frame-${String(i).padStart(4, "0")}.png`);
      const { data } = await cdp.send("Page.captureScreenshot", { format: "png", optimizeForSpeed: true });
      await writeFile(framePath, Buffer.from(data, "base64"));
      if (shot.lockedCamera) {
        const items = await page.evaluate(() => {
          const detail = { items: [] as { id: string; mode: string; x: number; y: number }[] };
          window.dispatchEvent(new CustomEvent("noopolis:capture-traffic", { detail }));
          return detail.items;
        });
        traffic.push({ frame: i, items });
      }
      if (!opts.scout && shot.id === MOTION_STRIP_SHOT && i < MOTION_STRIP_FRAMES) {
        const stripPath = path.join(motionStripDir, `frame-${String(i).padStart(2, "0")}.png`);
        await copyFile(framePath, stripPath);
        motionStrip.push(stripPath);
      }
    }
    const endStats = await readPageStats(page);
    if (traffic.length) await writeFile(path.join(opts.scratchDir, `${shot.id}-traffic.json`), JSON.stringify(traffic));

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
  if (!Number.isInteger(port) || port < 55961 || port > 55965) throw Error("Use a landing capture port (55961 to 55965).");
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
