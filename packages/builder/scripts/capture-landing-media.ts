// Repeatable headless capture and encoding script for the landing page slideshow.
// Usage:
//   node --conditions=noopolis-source packages/builder/scripts/capture-landing-media.ts [--scout] [--shot=<id>] [--measure-webp]
import { execFile } from "node:child_process";
import { mkdir, rm, stat, writeFile } from "node:fs/promises";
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
import { launchChrome } from "./chrome-driver.ts";
import { LANDING_SHOTS, type LandingCityId, type LandingShot } from "./landing-shots.ts";
import { serveDist } from "./static-site-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

const execFileAsync = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../../..");
const defaultOutDir = path.join(repoRoot, "website/public/landing");
const defaultScratchDir = "/private/tmp/claude-501/-Users-apresmoi-Documents-noopolis-org/a12934f8-01d2-435b-9348-8d0626aba4e0/scratchpad/landing";
const CAPTURE_PORT = 55961;
const WIDTH = 1920;
const HEIGHT = 1080;

const CAPTURE_CSS = `
.topbar, .rail, .workspace-sidebar, .outline-panel, .inspector, .world-hud, .view-dock,
.stage-tools, .stage-bottom, .add-wrap, .orbit-nodes, .orbit-pages, .city-minimap,
.map-credit, .load-progress, .city-route-warning, .street-tooltip, #toast, #dialog {
  display: none !important;
  visibility: hidden !important;
}
.live-mount {
  opacity: 0 !important;
  pointer-events: none !important;
}
.shell, .map-panel, .map-stage, .orbit-pane, .orbit-space {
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
  project.liveWeather = { mode: "scripted", pattern: ["sun"], interval: 60, chance: 0 };
  return project;
}

async function waitFrames(page: Page, count: number): Promise<void> {
  await page.evaluate(
    (n) =>
      new Promise<void>((resolve) => {
        let left = n;
        const step = (): void => {
          if (--left <= 0) resolve();
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
    count,
  );
}

async function startPanDrag(page: Page): Promise<void> {
  await page.evaluate(() => {
    const space = document.querySelector<HTMLElement>(".orbit-space");
    if (!space) return;
    const cx = window.innerWidth / 2, cy = window.innerHeight / 2;
    const ev = (type: string, x: number, y: number): PointerEvent =>
      new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, pointerType: "mouse", button: 0, buttons: 1, clientX: x, clientY: y });
    space.dispatchEvent(ev("pointerdown", cx, cy));
    window.dispatchEvent(ev("pointermove", cx + 5, cy));
    window.dispatchEvent(ev("pointermove", cx, cy));
  });
}

async function movePanDrag(page: Page, totalDx: number, totalDy: number, done = false): Promise<void> {
  await page.evaluate(
    ({ xOff, yOff, up }) => {
      const cx = window.innerWidth / 2, cy = window.innerHeight / 2;
      window.dispatchEvent(
        new PointerEvent(up ? "pointerup" : "pointermove", {
          bubbles: true, cancelable: true, pointerId: 7, pointerType: "mouse",
          button: 0, buttons: up ? 0 : 1, clientX: cx + xOff, clientY: cy + yOff,
        }),
      );
    },
    { xOff: totalDx, yOff: totalDy, up: done },
  );
}

async function openShotPage(page: Page, origin: string, shot: LandingShot): Promise<void> {
  const project = societyForCity(shot.city, shot);
  const viewKey = "noopolis.view.v2." + project.id;
  const viewState = {
    view: "3d",
    cityVersion: 2,
    canvasLayout: 2,
    focus: project.id,
    selected: project.rootGroupId || project.id,
    cityAnchor: [...shot.anchor],
    yaw: shot.yaw,
    tilt: shot.tilt,
    zoom: shot.zoom,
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
  await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached", timeout: 60000 });

  // Jump via the real Session Activity time-jump control to the target morning-rush minute so
  // rush-hour car cohorts, delivery vans, taxis, trams, S-Bahn trains and commuters are all active.
  const activityBtn = page.getByRole("button", { name: "Show session activity" });
  await activityBtn.click();
  const timeInput = page.locator(".activity-time-input");
  await timeInput.waitFor({ timeout: 15000 });
  await timeInput.fill(shot.targetTime);
  await page.locator(".activity-jump-btn").click();
  const [th = 8, tm = 0] = shot.targetTime.split(":").map(Number);
  const targetMinutes = th * 60 + tm;
  await page.waitForFunction(
    (wantMin) => {
      const dock = document.querySelector<HTMLElement>(".live-dock");
      if (dock?.getAttribute("aria-busy") !== "false") return false;
      const match = /(\d{2}):(\d{2})/.exec(dock.querySelector(".live-time")?.textContent ?? "");
      if (!match) return false;
      const curMin = Number(match[1]) * 60 + Number(match[2]);
      return curMin >= wantMin - 5 && curMin <= wantMin + 10;
    },
    targetMinutes,
    { timeout: 120000, polling: 150 },
  );
  // Close the activity sidebar, then expand the WebGL canvas full-screen cleanly.
  await activityBtn.click();
  await page.addStyleTag({ content: CAPTURE_CSS });

  // Advance a few live ticks so traffic, trams and walkers settle cleanly into smooth motion.
  const arrivedTick = await page.evaluate(() => Number(document.querySelector<HTMLElement>(".orbit-pane")?.dataset["liveTick"] ?? 0));
  await page.waitForFunction(
    (minTick) => Number(document.querySelector<HTMLElement>(".orbit-pane")?.dataset["liveTick"] ?? 0) >= minTick,
    arrivedTick + shot.settleTicks,
    { timeout: 60000, polling: 100 },
  );
  // Wait for map tiles in the 1920x1080 frustum to finish streaming in.
  await waitFrames(page, 45);
}

async function encodeStill(pngPath: string, outDir: string, id: string): Promise<{ avifBytes: number; webpBytes: number }> {
  const avifPath = path.join(outDir, `${id}.avif`);
  const webpPath = path.join(outDir, `${id}.webp`);
  await execFileAsync("avifenc", ["--min", "28", "--max", "40", "--speed", "6", "--yuv", "420", pngPath, avifPath]);
  await execFileAsync("cwebp", ["-q", "78", "-m", "6", pngPath, "-o", webpPath]);
  const [avifStat, webpStat] = await Promise.all([stat(avifPath), stat(webpPath)]);
  return { avifBytes: avifStat.size, webpBytes: webpStat.size };
}

async function encodeSeamlessLoop(
  framesDir: string,
  outDir: string,
  shot: LandingShot,
  measureWebp: boolean,
): Promise<{ webmBytes: number; mp4Bytes: number; animatedWebpBytes?: number }> {
  const webmPath = path.join(outDir, `${shot.id}.webm`);
  const mp4Path = path.join(outDir, `${shot.id}.mp4`);
  const pattern = path.join(framesDir, "frame-%04d.png");
  const dur = shot.durationSec;
  const ov = shot.overlapSec;
  // Crossfade the final overlapSec tail into the opening overlapSec head for a seamless loop.
  const loopFilter = [
    `[0:v]split[main][tail]`,
    `[main]trim=start=0:duration=${dur},setpts=PTS-STARTPTS[base]`,
    `[tail]trim=start=${dur}:duration=${ov},setpts=PTS-STARTPTS[wrap]`,
    `[base]split[head][rest]`,
    `[head]trim=start=0:duration=${ov},setpts=PTS-STARTPTS[h0]`,
    `[rest]trim=start=${ov}:duration=${dur - ov},setpts=PTS-STARTPTS[r0]`,
    `[wrap][h0]blend=all_expr='A*(1-T/${ov})+B*(T/${ov})'[blended]`,
    `[blended][r0]concat=n=2:v=1:a=0,format=yuv420p[out]`,
  ].join(";");

  // Encode AV1 WebM, automatically stepping CRF slightly if needed to keep under 1.5 MB.
  let av1Crf = shot.av1Crf ?? 38;
  for (let attempt = 0; attempt < 4; attempt++) {
    await execFileAsync("ffmpeg", [
      "-y",
      "-framerate", String(shot.fps),
      "-i", pattern,
      "-filter_complex", loopFilter,
      "-map", "[out]",
      "-c:v", "libsvtav1",
      "-crf", String(av1Crf),
      "-preset", "6",
      "-g", String(shot.fps * 2),
      "-an",
      webmPath,
    ]);
    const size = (await stat(webmPath)).size;
    if (size <= 1_500_000) break;
    av1Crf += 5;
  }

  // Encode H.264 MP4 fallback, keeping under 1.5 MB.
  let h264Crf = shot.h264Crf ?? 27;
  for (let attempt = 0; attempt < 4; attempt++) {
    await execFileAsync("ffmpeg", [
      "-y",
      "-framerate", String(shot.fps),
      "-i", pattern,
      "-filter_complex", loopFilter,
      "-map", "[out]",
      "-c:v", "libx264",
      "-profile:v", "high",
      "-level", "4.1",
      "-crf", String(h264Crf),
      "-preset", "slow",
      "-g", String(shot.fps * 2),
      "-movflags", "+faststart",
      "-an",
      mp4Path,
    ]);
    const size = (await stat(mp4Path)).size;
    if (size <= 1_500_000) break;
    h264Crf += 3;
  }

  const [webmStat, mp4Stat] = await Promise.all([stat(webmPath), stat(mp4Path)]);
  let animatedWebpBytes: number | undefined;
  if (measureWebp) {
    const animPath = path.join(defaultScratchDir, `${shot.id}-animated-test.webp`);
    await mkdir(defaultScratchDir, { recursive: true });
    const count = Math.round(shot.durationSec * shot.fps);
    const frameArgs = Array.from({ length: count }, (_, i) => path.join(framesDir, `frame-${String(i).padStart(4, "0")}.png`));
    await execFileAsync("img2webp", ["-loop", "0", "-d", String(Math.round(1000 / shot.fps)), "-lossy", "-q", "72", "-m", "2", ...frameArgs, "-o", animPath]);
    animatedWebpBytes = (await stat(animPath)).size;
  }
  return { webmBytes: webmStat.size, mp4Bytes: mp4Stat.size, ...(animatedWebpBytes !== undefined ? { animatedWebpBytes } : {}) };
}

async function captureShot(
  origin: string,
  shot: LandingShot,
  opts: { scout: boolean; outDir: string; scratchDir: string; measureWebp: boolean },
): Promise<Record<string, unknown>> {
  const browser = await launchChrome();
  try {
    const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });
    await page.clock.install();
    await openShotPage(page, origin, shot);

    const stats = await page.evaluate(() => {
      const pane = document.querySelector<HTMLElement>(".orbit-pane");
      return {
        tick: pane?.dataset["liveTick"],
        walkers: pane?.dataset["drawnWalkers"],
        robots: pane?.dataset["drawnWalkerRobots"],
        dots: pane?.dataset["drawnWalkerDots"],
        vehicles: pane?.dataset["liveVehicles"],
        driving: pane?.dataset["liveCarsDriving"],
        trams: pane?.dataset["liveTrams"],
        trains: pane?.dataset["liveTrains"],
        buses: pane?.dataset["liveBuses"],
      };
    });

    if (opts.scout) {
      const scoutDir = path.join(opts.scratchDir, "scout");
      await mkdir(scoutDir, { recursive: true });
      const pngPath = path.join(scoutDir, `${shot.id}.png`);
      await page.screenshot({ path: pngPath, type: "png" });
      console.log(`[scout] ${shot.id}:`, stats, "->", pngPath);
      return { id: shot.id, stats, pngPath };
    }

    await mkdir(opts.outDir, { recursive: true });
    const framesDir = path.join(opts.scratchDir, "frames", shot.id);
    await rm(framesDir, { recursive: true, force: true });
    await mkdir(framesDir, { recursive: true });

    if (shot.kind === "still") {
      const pngPath = path.join(framesDir, "still.png");
      await page.screenshot({ path: pngPath, type: "png" });
      const stillSizes = await encodeStill(pngPath, opts.outDir, shot.id);
      await rm(framesDir, { recursive: true, force: true });
      console.log(`[still] ${shot.id}:`, stats, stillSizes);
      return { id: shot.id, kind: "still", stats, ...stillSizes };
    }

    const totalFrames = Math.round((shot.durationSec + shot.overlapSec) * shot.fps);
    const frameMs = 1000 / shot.fps;
    const [rx, ry] = shot.panRadius;
    const offsetAt = (frameIndex: number): [number, number] => {
      const phase = (2 * Math.PI * (frameIndex / shot.fps)) / shot.durationSec;
      return [rx * (1 - Math.cos(phase)), ry * Math.sin(phase)];
    };

    // Pause Playwright's virtual clock to capture exact 24 fps frames on a periodic closed camera path
    // so architecture aligns pixel-for-pixel across the loop seam with zero ghosting.
    const now = await page.evaluate(() => Date.now() + 1000);
    await page.clock.pauseAt(now);
    await startPanDrag(page);

    for (let i = 0; i < totalFrames; i++) {
      if (i > 0) {
        const [ox, oy] = offsetAt(i);
        await movePanDrag(page, ox, oy);
        await page.clock.runFor(Math.round(frameMs));
        await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached", timeout: 10000 }).catch(() => {});
        await page.clock.runFor(1);
      }
      const framePath = path.join(framesDir, `frame-${String(i).padStart(4, "0")}.png`);
      await page.screenshot({ path: framePath, type: "png" });
    }
    const [lastX, lastY] = offsetAt(totalFrames - 1);
    await movePanDrag(page, lastX, lastY, true);
    const endTick = await page.evaluate(() => document.querySelector<HTMLElement>(".orbit-pane")?.dataset["liveTick"]);

    const posterSource = path.join(framesDir, "frame-0000.png");
    const posterSizes = await encodeStill(posterSource, opts.outDir, shot.id);
    const videoSizes = await encodeSeamlessLoop(framesDir, opts.outDir, shot, opts.measureWebp);
    await rm(framesDir, { recursive: true, force: true });
    console.log(`[video] ${shot.id}:`, { ...stats, endTick }, { ...posterSizes, ...videoSizes });
    return { id: shot.id, kind: "video", stats: { ...stats, endTick }, ...posterSizes, ...videoSizes };
  } finally {
    await browser.close();
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const scout = args.includes("--scout");
  const measureWebp = args.includes("--measure-webp");
  const shotFilter = args.find((a) => a.startsWith("--shot="))?.slice("--shot=".length);
  const shots = shotFilter ? LANDING_SHOTS.filter((s) => s.id === shotFilter) : LANDING_SHOTS;
  if (!shots.length) throw Error(`Unknown shot: ${shotFilter}`);

  const site = await serveDist(CAPTURE_PORT);
  const results: Record<string, unknown>[] = [];
  try {
    for (let i = 0; i < shots.length; i++) {
      const shot = shots[i]!;
      const res = await captureShot(site.origin, shot, {
        scout,
        outDir: defaultOutDir,
        scratchDir: defaultScratchDir,
        measureWebp: measureWebp && i === 0,
      });
      results.push(res);
    }
  } finally {
    await site.close();
  }

  if (!scout) {
    await mkdir(defaultScratchDir, { recursive: true });
    const reportPath = path.join(defaultScratchDir, "media-report.json");
    await writeFile(reportPath, JSON.stringify(results, null, 2) + "\n", "utf8");
    console.log("Wrote media report:", reportPath);
  }
}

await main();
