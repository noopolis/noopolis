// Headless daytime proof shots: Centraal platform boarding and Kalverstraat shop doors (NOOPOLIS_LIVE_ARTIFACTS).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdir, stat } from "node:fs/promises";
import path from "node:path";
import { PNG } from "pngjs";
import { test } from "vitest";
import type { Page } from "playwright-core";
import type { Society } from "@noopolis/model";
import { amsterdamSociety } from "../src/simulation/catalog/amsterdam-society.ts";
import { CAPTURE_CSS, openWorldForCapture, paintCaptureLighting, waitFrames } from "./capture-helpers.ts";
import { driver, launchChrome } from "./chrome-driver.ts";
import { serveDist } from "./static-site-driver.ts";

const viewport = { width: 1440, height: 900 };
const outDir = process.env.NOOPOLIS_LIVE_ARTIFACTS ?? "/tmp/noopolis-station-doors";

type PlatformPose = {
  anchor: readonly [number, number, number];
  yaw: number;
  tilt: number;
  zoom: number;
  captureFov?: number;
};

/** GVB tram 2 registry stop (packages/registry/cities/amsterdam/transit.json). */
const centraalStop = { x: 183, z: -243 };

/** Low platform-side view toward tram 2 stand (baked stop 184.07, 0.33, -243.64). */
const centraalPlatform: PlatformPose = {
  anchor: [176.8, 0.92, -239.2],
  yaw: -0.86,
  tilt: 0.02,
  zoom: 73,
  captureFov: 47,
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

type CaptureItem = { mode: string; x: number; y: number; at: number[]; stopped?: boolean };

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
  await waitMorningWindow(page, 8 * 60 + 8, 8 * 60 + 28);
  await page.waitForFunction(
    () => Number(document.querySelector<HTMLElement>(".orbit-pane")?.dataset.liveTrams ?? 0) > 0,
    { timeout: 120_000, polling: 250 },
  );
  await applyPose(page, centraalPlatform);
  await page.waitForFunction(
    (ctx) => {
      const detail: { items: CaptureItem[] } = { items: [] };
      window.dispatchEvent(new CustomEvent("noopolis:capture-traffic", { detail }));
      const near = (item: CaptureItem) => Math.hypot(item.at[0]! - ctx.sx, item.at[2]! - ctx.sz);
      const tram = detail.items.find((item) => item.mode === "tram" && item.stopped && near(item) < 14
        && item.x > ctx.w * 0.15 && item.x < ctx.w * 0.85 && item.y > ctx.h * 0.25 && item.y < ctx.h * 0.88);
      const people = detail.items.filter((item) => item.mode === "walk"
        && item.x > ctx.w * 0.08 && item.x < ctx.w * 0.92 && item.y > ctx.h * 0.22 && item.y < ctx.h * 0.92);
      return !!tram && people.length >= 2;
    },
    { sx: centraalStop.x, sz: centraalStop.z, w: viewport.width, h: viewport.height },
    { timeout: 180_000, polling: 350 },
  );
}

async function screenshotPair(
  page: Page,
  baseId: string,
  minute: number,
  gapMs: number,
): Promise<{ a: string; b: string }> {
  await paintCaptureLighting(page, minute);
  await page.waitForFunction(
    () => document.querySelector(".orbit-pane")?.getAttribute("data-map-tiles-pending") === "0",
    { timeout: 120_000 },
  ).catch(() => {});
  await waitFrames(page, 28);
  const a = path.join(outDir, `${baseId}-a.png`);
  const b = path.join(outDir, `${baseId}-b.png`);
  await page.screenshot({ path: a, fullPage: false });
  await page.waitForTimeout(gapMs);
  await waitFrames(page, 12);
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
  assert.ok(changed > 80, `${baseId} pair should show movement between frames (${changed} pixel buckets)`);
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
  await page.waitForFunction(
    (door) => {
      const detail: { items: CaptureItem[] } = { items: [] };
      window.dispatchEvent(new CustomEvent("noopolis:capture-traffic", { detail }));
      return detail.items.filter((item) => item.mode === "walk"
        && Math.hypot(item.at[0]! - door.x, item.at[2]! - door.z) < 22).length >= 2;
    },
    kalverDoorAt,
    { timeout: 240_000, polling: 400 },
  );
  await applyPose(page, {
    anchor: [-33.8, 1.06, 59.2],
    yaw: 1.38,
    tilt: 0.34,
    zoom: 66,
    captureFov: 54,
  });
  await page.waitForFunction(
    (size) => {
      const detail: { items: CaptureItem[] } = { items: [] };
      window.dispatchEvent(new CustomEvent("noopolis:capture-traffic", { detail }));
      return detail.items.filter((item) => item.mode === "walk"
        && item.x > size.w * 0.2 && item.x < size.w * 0.8 && item.y > size.h * 0.28 && item.y < size.h * 0.88).length >= 2;
    },
    { w: viewport.width, h: viewport.height },
    { timeout: 120_000, polling: 400 },
  );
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
  const page = await browser.newPage({ viewport, reducedMotion: "reduce" });
  page.setDefaultTimeout(120_000);
  await page.addStyleTag({ content: CAPTURE_CSS });
  const origin = site.origin + "/";
  const project = structuredClone(amsterdamSociety());
  project.liveSession = { ...project.liveSession, startMinute: 7 * 60 + 40, weather: false, speed: 14 };

  await openCentraalCapture(page, origin, project);
  const centraal = await screenshotPair(page, "centraal-platform-0815", 8 * 60 + 15, 3500);

  await openKalverCapture(page, origin, structuredClone(project));
  const kalver = await screenshotPair(page, "kalverstraat-door-0815", 9 * 60 + 8, 3500);

  assert.ok(centraal.a.endsWith(".png") && kalver.a.endsWith(".png"));
});