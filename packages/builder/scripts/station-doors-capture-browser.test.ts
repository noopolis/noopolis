// Headless daytime proof shots: Centraal platform boarding and Kalverstraat shop doors (NOOPOLIS_LIVE_ARTIFACTS).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdir, stat } from "node:fs/promises";
import path from "node:path";
import { PNG } from "pngjs";
import { test } from "vitest";
import type { CDPSession, Page } from "playwright-core";
import type { Society } from "@noopolis/model";
import { amsterdamSociety } from "../src/simulation/catalog/index.ts";
import { CAPTURE_CSS, openWorldForCapture, paintCaptureLighting, waitFrames } from "./capture-helpers.ts";
import { driver, launchChrome } from "./chrome-driver.ts";
import { serveDist } from "./static-site-driver.ts";
import { idleFor } from "./time-driver.ts";
import { RAILWAY_PLATFORM_Y } from "../src/worlds/engines/street/layout/city-map-levels.ts";
import {
  applyPlatformPose,
  assertCentraalSilhouettes,
  centraalWorldProof,
  sampleCaptureTrafficNear,
  type PlatformPose,
  type PlatformProbe,
} from "./station-doors-capture-proof.ts";

const viewport = { width: 1440, height: 900 };
const outDir = process.env.NOOPOLIS_LIVE_ARTIFACTS ?? "/tmp/noopolis-station-doors";
const centraalStop = { x: 221, z: -259.5 };
const platformEye = RAILWAY_PLATFORM_Y + 1.72;
const platformProbe = (): PlatformProbe => ({ sx: centraalStop.x, sz: centraalStop.z, w: viewport.width, h: viewport.height });

const centraalPlatformScouts: PlatformPose[] = [
  { anchor: [219.5, platformEye, -258.2], yaw: 0.12, tilt: 0.44, zoom: 19, captureFov: 50 },
  { anchor: [218.2, platformEye, -259.4], yaw: -0.08, tilt: 0.46, zoom: 18, captureFov: 52 },
  { anchor: [221.8, platformEye, -257.6], yaw: -1.42, tilt: 0.4, zoom: 20, captureFov: 48 },
  { anchor: [215.5, platformEye, -260.5], yaw: 0.35, tilt: 0.42, zoom: 22, captureFov: 50 },
];

const kalverDoorAt = { x: -36.15, z: 63.78 };
const kalverstraatScout: PlatformPose = {
  anchor: [kalverDoorAt.x, 9, kalverDoorAt.z - 2],
  yaw: -1.55,
  tilt: 0.48,
  zoom: 15,
  captureFov: 55,
};

type CaptureItem = { mode: string; x: number; y: number; at: number[] };

async function ensureLive(page: Page): Promise<void> {
  const play = page.getByRole("button", { name: "Play live simulation" });
  if (await play.count()) await play.click();
  await page.locator('.live-dock[aria-busy="false"]').waitFor({ timeout: 120_000 });
}

async function waitMorningWindow(page: Page, minMins: number, maxMins: number): Promise<void> {
  await page.waitForFunction(
    (window) => {
      const text = document.querySelector(".live-time")?.textContent ?? "";
      const match = /(\d{2}):(\d{2})/.exec(text);
      if (!match) return false;
      const mins = Number(match[1]) * 60 + Number(match[2]);
      return mins >= window.lo && mins <= window.hi;
    },
    { lo: minMins, hi: maxMins },
    { timeout: 120_000, polling: 200 },
  );
}

async function waitCentraalPlatform(page: Page): Promise<void> {
  const probe = platformProbe();
  await waitMorningWindow(page, 8 * 60 + 10, 8 * 60 + 20);
  await page.waitForFunction(
    (ctx) => {
      const detail: {
        items: { mode: string; service?: string; stopped?: boolean; at: number[] }[];
        worldNear: { sx: number; sz: number; r: number };
      } = { items: [], worldNear: { sx: ctx.sx, sz: ctx.sz, r: 40 } };
      window.dispatchEvent(new CustomEvent("noopolis:capture-traffic", { detail }));
      const near = (item: { at: number[] }) => Math.hypot(item.at[0]! - ctx.sx, item.at[2]! - ctx.sz) < 20;
      const rail = (mode: string) => mode === "train" || mode === "rail";
      return detail.items.some((item) => rail(item.mode) && typeof item.service === "string"
        && item.service.startsWith("line-") && item.stopped && near(item));
    },
    { sx: centraalStop.x, sz: centraalStop.z },
    { timeout: 240_000, polling: 400 },
  );
  await page.waitForFunction(
    (ctx) => {
      const detail: {
        items: { mode: string; model?: string; at: number[] }[];
        worldNear: { sx: number; sz: number; r: number };
      } = { items: [], worldNear: { sx: ctx.sx, sz: ctx.sz, r: 42 } };
      window.dispatchEvent(new CustomEvent("noopolis:capture-traffic", { detail }));
      const near = (item: { at: number[] }) => Math.hypot(item.at[0]! - ctx.sx, item.at[2]! - ctx.sz) < 34;
      const walker = (item: { mode: string; model?: string }) =>
        item.mode === "walk" || item.model === "robot" || item.model === "dot";
      const nearWalkers = detail.items.filter((item) => walker(item) && near(item)).length;
      const drawnDots = Number(document.querySelector<HTMLElement>(".orbit-pane")?.dataset.drawnWalkerDots ?? 0);
      return nearWalkers >= 3 || drawnDots >= 24;
    },
    { sx: centraalStop.x, sz: centraalStop.z },
    { timeout: 180_000, polling: 350 },
  );
  await pauseForCapture(page);
  const nearItems = await sampleCaptureTrafficNear(page, probe, 40);
  const rail = (mode: string) => mode === "train" || mode === "rail";
  const world = centraalWorldProof(nearItems, probe);
  assert.ok(world.serviceTrain?.id, `expected a stopped NS train near Centraal: ${JSON.stringify(nearItems.filter((i) => rail(i.mode)).slice(0, 4))}`);
  assert.ok(world.walkersNear >= 3, `expected walkers near Centraal (${world.walkersNear})`);
  centraalTrainId = world.serviceTrain.id;
  centraalWalkersNear = world.walkersNear;
  await applyPlatformPose(page, centraalPlatformScouts[0]!);
  await waitFrames(page, 36);
}

async function pauseForCapture(page: Page): Promise<void> {
  const pause = page.getByRole("button", { name: "Pause live simulation" });
  if (await pause.isVisible()) await pause.click();
  await page.locator('.live-dock[aria-busy="false"]').waitFor({ timeout: 120_000 });
}

async function screenshotPair(
  page: Page,
  cdp: CDPSession,
  baseId: string,
  minute: number,
  minTicksBetween: number,
  proveFrame: ((page: Page, cdp: CDPSession, label: string) => Promise<void>) | undefined,
  secondMinute = minute,
  lit = true,
  minChangedBuckets = 80,
  frozenPair = false,
): Promise<{ a: string; b: string }> {
  await pauseForCapture(page);
  if (lit) await paintCaptureLighting(page, minute);
  await page.waitForFunction(
    () => document.querySelector(".orbit-pane")?.getAttribute("data-map-tiles-pending") === "0",
    { timeout: 120_000 },
  ).catch(() => {});
  await waitFrames(page, 28);
  if (proveFrame) await proveFrame(page, cdp, `${baseId} frame-a`);
  const a = path.join(outDir, `${baseId}-a.png`);
  const b = path.join(outDir, `${baseId}-b.png`);
  await page.screenshot({ path: a, fullPage: false });
  const tickBefore = Number(await page.locator(".orbit-pane").getAttribute("data-live-tick") ?? 0);
  let tickAfter = tickBefore;
  if (frozenPair) {
    await waitFrames(page, 32);
  } else {
    await ensureLive(page);
    await idleFor(page, 12_000);
    await page.waitForFunction(
      (want) => Number(document.querySelector<HTMLElement>(".orbit-pane")?.dataset.liveTick ?? 0) >= want,
      tickBefore + minTicksBetween,
      { timeout: 180_000, polling: 150 },
    );
    tickAfter = Number(await page.locator(".orbit-pane").getAttribute("data-live-tick") ?? 0);
    assert.ok(tickAfter > tickBefore, `${baseId} should advance live ticks (${tickBefore} -> ${tickAfter})`);
  }
  await pauseForCapture(page);
  if (lit && secondMinute !== minute) await paintCaptureLighting(page, secondMinute);
  await waitFrames(page, 35);
  if (proveFrame) await proveFrame(page, cdp, `${baseId} frame-b`);
  await page.screenshot({ path: b, fullPage: false });
  for (const file of [a, b]) {
    const info = await stat(file);
    assert.ok(info.size > 40_000, `${file} should be a full render`);
    const png = PNG.sync.read(readFileSync(file));
    assert.equal(png.width, viewport.width);
  }
  const aPng = PNG.sync.read(readFileSync(a));
  const bPng = PNG.sync.read(readFileSync(b));
  let changed = 0;
  for (let i = 0; i < aPng.data.length; i += 16) {
    if (Math.max(Math.abs(aPng.data[i]! - bPng.data[i]!), Math.abs(aPng.data[i + 1]! - bPng.data[i + 1]!),
      Math.abs(aPng.data[i + 2]! - bPng.data[i + 2]!)) >= 24) changed++;
  }
  assert.ok(changed > minChangedBuckets,
    `${baseId} pair should show movement between frames (${changed} pixel buckets, ticks ${tickBefore}->${tickAfter})`);
  return { a, b };
}

async function openCentraalCapture(page: Page, origin: string, project: Society): Promise<void> {
  const pose = centraalPlatformScouts[0]!;
  await openWorldForCapture(page, origin, project, {
    camera: { anchor: pose.anchor, yaw: pose.yaw, tilt: pose.tilt, zoom: pose.zoom },
    targetTime: "08:14",
    settleTicks: 0,
    waitRenderFrames: 40,
    look: "day",
    capture: "landing",
    readyTimeoutMs: 120_000,
  });
  await ensureLive(page);
  await waitCentraalPlatform(page);
}

async function openKalverCapture(page: Page, origin: string, project: Society): Promise<void> {
  await openWorldForCapture(page, origin, project, {
    camera: {
      anchor: kalverstraatScout.anchor,
      yaw: kalverstraatScout.yaw,
      tilt: kalverstraatScout.tilt,
      zoom: kalverstraatScout.zoom,
    },
    targetTime: "09:08",
    settleTicks: 0,
    waitRenderFrames: 35,
    look: "day",
    capture: "landing",
    readyTimeoutMs: 120_000,
  });
  await ensureLive(page);
  await waitMorningWindow(page, 9 * 60 + 4, 9 * 60 + 18);
  await applyPlatformPose(page, kalverstraatScout);
  await ensureLive(page);
  await page.waitForFunction(
    (ctx) => {
      const detail: { items: CaptureItem[] } = { items: [] };
      window.dispatchEvent(new CustomEvent("noopolis:capture-traffic", { detail }));
      const nearDoor = detail.items.filter((item) => item.mode === "walk"
        && Math.hypot(item.at[0]! - ctx.dx, item.at[2]! - ctx.dz) < 22);
      return nearDoor.filter((item) => item.x > ctx.w * 0.15 && item.x < ctx.w * 0.85
        && item.y > ctx.h * 0.25 && item.y < ctx.h * 0.9).length >= 2;
    },
    { dx: kalverDoorAt.x, dz: kalverDoorAt.z, w: viewport.width, h: viewport.height },
    { timeout: 240_000, polling: 400 },
  );
}

async function capturePage(browser: Awaited<ReturnType<typeof launchChrome>>): Promise<{ page: Page; cdp: CDPSession }> {
  const page = await browser.newPage({ viewport, reducedMotion: "reduce" });
  await page.clock.install();
  await page.addStyleTag({ content: CAPTURE_CSS });
  const cdp = await page.context().newCDPSession(page);
  return { page, cdp };
}

function amsterdamCaptureProject(): Society {
  const project = structuredClone(amsterdamSociety());
  project.liveSession = { ...project.liveSession, startMinute: 7 * 60 + 45, weather: false, speed: 20 };
  return project;
}

let centraalTrainId: string | undefined;
let centraalWalkersNear = 0;

const proveCentraal = (page: Page, cdp: CDPSession, label: string): Promise<void> =>
  assertCentraalSilhouettes(page, cdp, platformProbe(), label, centraalTrainId, centraalWalkersNear);

test("station and door daytime captures", {
  skip: !driver,
  timeout: 480_000,
}, async (t) => {
  await mkdir(outDir, { recursive: true });
  const site = await serveDist();
  t.onTestFinished(() => site.close());
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const origin = site.origin + "/";

  const { page: centraalPage, cdp: centraalCdp } = await capturePage(browser);
  await openCentraalCapture(centraalPage, origin, amsterdamCaptureProject());
  const centraal = await screenshotPair(centraalPage, centraalCdp, "centraal-platform-0815", 8 * 60 + 15, 0, proveCentraal,
    8 * 60 + 16, true, 24, true);
  await centraalPage.close();

  const { page: kalverPage, cdp: kalverCdp } = await capturePage(browser);
  const kalverProject = amsterdamCaptureProject();
  kalverProject.liveSession = { ...kalverProject.liveSession, speed: 60 };
  await openKalverCapture(kalverPage, origin, kalverProject);
  const kalver = await screenshotPair(kalverPage, kalverCdp, "kalverstraat-door-0815", 9 * 60 + 8, 20, undefined, 9 * 60 + 10, true, 8);
  await kalverPage.close();
  void kalverCdp;

  assert.ok(centraal.a.endsWith(".png") && kalver.a.endsWith(".png"));
});