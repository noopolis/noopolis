// Headless daytime proof shots: Centraal platform boarding and Kalverstraat shop doors (NOOPOLIS_LIVE_ARTIFACTS).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdir, stat } from "node:fs/promises";
import path from "node:path";
import { PNG } from "pngjs";
import { test } from "vitest";
import type { Page } from "playwright-core";
import type { Society } from "@noopolis/model";
import { amsterdamSociety } from "../src/simulation/catalog/index.ts";
import { CAPTURE_CSS, openWorldForCapture, paintCaptureLighting, waitFrames } from "./capture-helpers.ts";
import { driver, launchChrome } from "./chrome-driver.ts";
import { serveDist } from "./static-site-driver.ts";
import { idleFor } from "./time-driver.ts";

const viewport = { width: 1440, height: 900 };
const outDir = process.env.NOOPOLIS_LIVE_ARTIFACTS ?? "/tmp/noopolis-station-doors";

type PlatformPose = {
  anchor: readonly [number, number, number];
  yaw: number;
  tilt: number;
  zoom: number;
  captureFov?: number;
};

/** NS Centraal on the west corridor (`ic-direct` stop in transit.json). */
const centraalStop = { x: 221, z: -259.5 };

/** Low platform-side view toward NS intercity at Centraal. */
const centraalPlatform: PlatformPose = {
  anchor: [212.5, 1.15, -252.8],
  yaw: -0.62,
  tilt: 0.05,
  zoom: 62,
  captureFov: 48,
};

/** Kalverstraat market doorway node (walk/doorway) from navigation bake. */
const kalverDoorAt = { x: -36.15, z: 63.78 };

const kalverstraatScout: PlatformPose = {
  anchor: [kalverDoorAt.x, 9, kalverDoorAt.z - 2],
  yaw: -1.55,
  tilt: 0.48,
  zoom: 15,
  captureFov: 55,
};

type CaptureItem = { mode: string; x: number; y: number; at: number[]; stopped?: boolean; service?: string };

async function ensureLive(page: Page): Promise<void> {
  const play = page.getByRole("button", { name: "Play live simulation" });
  if (await play.count()) await play.click();
  await page.locator('.live-dock[aria-busy="false"]').waitFor({ timeout: 120_000 });
}

async function applyPose(page: Page, pose: PlatformPose): Promise<void> {
  await page.evaluate(
    (pose) => window.dispatchEvent(new CustomEvent("noopolis:camera-pose", {
      detail: { cityAnchor: [...pose.anchor], yaw: pose.yaw, tilt: pose.tilt, zoom: pose.zoom, ...(pose.captureFov ? { captureFov: pose.captureFov } : {}) },
    })),
    pose,
  );
  await waitFrames(page, 25);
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
  await waitMorningWindow(page, 8 * 60 + 5, 8 * 60 + 35);
  await page.waitForFunction(
    () => {
      const models = document.querySelector<HTMLElement>(".orbit-pane")?.dataset.liveVehicleModels ?? "";
      return /train:/.test(models);
    },
    { timeout: 120_000, polling: 300 },
  );
  const platformViews: PlatformPose[] = [
    centraalPlatform,
    { anchor: [145, 1.6, -261.5], yaw: -0.35, tilt: 0.06, zoom: 58, captureFov: 52 },
    { anchor: [72, 2.8, -266], yaw: -0.08, tilt: 0.09, zoom: 78, captureFov: 56 },
  ];
  const ctx = { sx: centraalStop.x, sz: centraalStop.z, w: viewport.width, h: viewport.height };
  let seen = false;
  for (const pose of platformViews) {
    await applyPose(page, pose);
    try {
      await page.waitForFunction(
        (probe) => {
          const detail: { items: CaptureItem[] } = { items: [] };
          window.dispatchEvent(new CustomEvent("noopolis:capture-traffic", { detail }));
          const near = (item: CaptureItem) => Math.hypot(item.at[0]! - probe.sx, item.at[2]! - probe.sz);
          const rail = (item: CaptureItem): boolean => item.mode === "train" || item.mode === "rail";
          const train = detail.items.find((item) => rail(item)
            && near(item) < 70 && item.x > probe.w * 0.08 && item.x < probe.w * 0.92 && item.y > probe.h * 0.12 && item.y < probe.h * 0.92);
          const people = detail.items.filter((item) => item.mode === "walk"
            && item.x > probe.w * 0.08 && item.x < probe.w * 0.92 && item.y > probe.h * 0.2 && item.y < probe.h * 0.92);
          return !!train && people.length >= 1;
        },
        ctx,
        { timeout: 45_000, polling: 350 },
      );
      seen = true;
      break;
    } catch {
      // try the next platform camera
    }
  }
  assert.ok(seen, "expected a visible NS train and riders at Centraal");
}

async function pauseForCapture(page: Page): Promise<void> {
  const pause = page.getByRole("button", { name: "Pause live simulation" });
  if (await pause.isVisible()) await pause.click();
  await page.locator('.live-dock[aria-busy="false"]').waitFor({ timeout: 120_000 });
}

async function screenshotPair(
  page: Page,
  baseId: string,
  minute: number,
  minTicksBetween: number,
  secondMinute = minute,
  lit = true,
  minChangedBuckets = 80,
): Promise<{ a: string; b: string }> {
  await pauseForCapture(page);
  if (lit) await paintCaptureLighting(page, minute);
  await page.waitForFunction(
    () => document.querySelector(".orbit-pane")?.getAttribute("data-map-tiles-pending") === "0",
    { timeout: 120_000 },
  ).catch(() => {});
  await waitFrames(page, 28);
  const a = path.join(outDir, `${baseId}-a.png`);
  const b = path.join(outDir, `${baseId}-b.png`);
  await page.screenshot({ path: a, fullPage: false });
  const tickBefore = Number(await page.locator(".orbit-pane").getAttribute("data-live-tick") ?? 0);
  await ensureLive(page);
  await idleFor(page, 12_000);
  await page.waitForFunction(
    (want) => Number(document.querySelector<HTMLElement>(".orbit-pane")?.dataset.liveTick ?? 0) >= want,
    tickBefore + minTicksBetween,
    { timeout: 180_000, polling: 150 },
  );
  const tickAfter = Number(await page.locator(".orbit-pane").getAttribute("data-live-tick") ?? 0);
  assert.ok(tickAfter > tickBefore, `${baseId} should advance live ticks (${tickBefore} -> ${tickAfter})`);
  await pauseForCapture(page);
  if (lit && secondMinute !== minute) await paintCaptureLighting(page, secondMinute);
  await waitFrames(page, 35);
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
  await openWorldForCapture(page, origin, project, {
    camera: {
      anchor: centraalPlatform.anchor,
      yaw: centraalPlatform.yaw,
      tilt: centraalPlatform.tilt,
      zoom: centraalPlatform.zoom,
    },
    targetTime: "08:12",
    settleTicks: 0,
    waitRenderFrames: 35,
    look: "day",
    capture: "landing",
    readyTimeoutMs: 120_000,
  });
  await ensureLive(page);
  await waitCentraalPlatform(page);
  const startTick = await page.evaluate(() => Number(document.querySelector<HTMLElement>(".orbit-pane")?.dataset.liveTick ?? 0));
  await page.waitForFunction(
    (min) => Number(document.querySelector<HTMLElement>(".orbit-pane")?.dataset.liveTick ?? 0) >= min,
    startTick + 4,
    { timeout: 60_000, polling: 150 },
  );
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
  await applyPose(page, kalverstraatScout);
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

async function capturePage(browser: Awaited<ReturnType<typeof launchChrome>>): Promise<Page> {
  const page = await browser.newPage({ viewport, reducedMotion: "reduce" });
  await page.clock.install();
  await page.addStyleTag({ content: CAPTURE_CSS });
  return page;
}

function amsterdamCaptureProject(): Society {
  const project = structuredClone(amsterdamSociety());
  project.liveSession = { ...project.liveSession, startMinute: 7 * 60 + 30, weather: false, speed: 48 };
  return project;
}

test("station and door daytime captures", {
  skip: !driver,
  timeout: 420_000,
}, async (t) => {
  await mkdir(outDir, { recursive: true });
  const site = await serveDist();
  t.onTestFinished(() => site.close());
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const origin = site.origin + "/";

  const centraalPage = await capturePage(browser);
  await openCentraalCapture(centraalPage, origin, amsterdamCaptureProject());
  const centraal = await screenshotPair(centraalPage, "centraal-platform-0815", 8 * 60 + 15, 6);
  await centraalPage.close();

  const kalverPage = await capturePage(browser);
  const kalverProject = amsterdamCaptureProject();
  kalverProject.liveSession = { ...kalverProject.liveSession, speed: 60 };
  await openKalverCapture(kalverPage, origin, kalverProject);
  const kalver = await screenshotPair(kalverPage, "kalverstraat-door-0815", 9 * 60 + 8, 20, 9 * 60 + 10, true, 8);
  await kalverPage.close();

  assert.ok(centraal.a.endsWith(".png") && kalver.a.endsWith(".png"));
});