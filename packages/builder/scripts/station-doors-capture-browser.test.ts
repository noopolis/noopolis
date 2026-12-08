// Headless proof shots of the 08:15 Sprinter at Amsterdam Centraal: stopped at its platform with riders stepping
// off onto it in both frames, and nobody on the tracks (NOOPOLIS_LIVE_ARTIFACTS).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { PNG } from "pngjs";
import { test } from "vitest";
import type { CDPSession, Page } from "playwright-core";
import { amsterdamSociety } from "../src/simulation/catalog/index.ts";
import { trackUnder } from "../src/simulation/catalog/centraal-tracks.ts";
import { PLATFORM_OVER_TRACK, TRACK_Y } from "../src/worlds/engines/street/layout/city-map-levels.ts";
import { CAPTURE_CSS, openWorldForCapture, paintCaptureLighting, waitFrames } from "./capture-helpers.ts";
import { driver, launchChrome } from "./chrome-driver.ts";
import { changedPixels, hideCaptureActors, screenshot } from "./landing-traffic-capture.ts";
import { serveDist } from "./static-site-driver.ts";
import { playToTick } from "./time-driver.ts";

const viewport = { width: 1440, height: 900 };
const outDir = process.env.NOOPOLIS_LIVE_ARTIFACTS ?? "/tmp/noopolis-station-doors";
// The Sprinter from Zaandam stands at Centraal from 08:15:30 (tick 122 of a 07:45 start at 15 s a tick) to 08:16.
const train = "line-sprinter-zaandam/1";
const frames = [{ tick: 122, name: "a" }, { tick: 123, name: "b" }] as const;
const stop = { x: 226.7, z: -269.7, heading: 0.5403 };

// Standing back on the platform beside the train, looking along it to the doors.
function platformPose(): Record<string, unknown> {
  const dx = Math.cos(stop.heading), dz = Math.sin(stop.heading);
  const x = stop.x + 3 * dz - 5 * dx, z = stop.z - 3 * dx - 5 * dz;
  return { cityAnchor: [x, 2.3, z], yaw: Math.atan2(x - stop.x, z - stop.z), tilt: 0.3, zoom: 19, captureFov: 55 };
}

interface Item { id?: string; mode?: string; x: number; y: number; at: number[]; stopped?: boolean }

const sample = (page: Page): Promise<Item[]> => page.evaluate(() => {
  const detail: { items: Item[] } = { items: [] };
  window.dispatchEvent(new CustomEvent("noopolis:capture-traffic", { detail }));
  return detail.items;
});

async function withoutActors(page: Page, cdp: CDPSession, base: string, ids: string[]): Promise<number> {
  await hideCaptureActors(page, ids);
  const hidden = (await screenshot(cdp)).data;
  await hideCaptureActors(page, null);
  return changedPixels(page, base, hidden);
}

async function proveFrame(page: Page, cdp: CDPSession, label: string): Promise<string[]> {
  const items = await sample(page);
  const inner = (item: Item): boolean => item.x > viewport.width * 0.1 && item.x < viewport.width * 0.9
    && item.y > viewport.height * 0.1 && item.y < viewport.height * 0.9;
  const body = items.find((item) => item.id === train);
  assert.ok(body?.stopped && inner(body), `${label}: the Sprinter must stand at its platform in view (${JSON.stringify(body)})`);
  const stepping = items.filter((item) => item.id?.startsWith(`${train}.off.`) && inner(item));
  assert.ok(stepping.length >= 3, `${label}: riders must step off onto the platform (${stepping.length})`);
  const walkers = items.filter((item) => item.mode === "walk");
  const onTrack = walkers.filter(({ at }) => trackUnder(at[0]!, at[2]!) !== undefined);
  assert.deepEqual(onTrack.map(({ id, at }) => `${id} at ${at.map((n) => n.toFixed(2)).join(",")}`), [], `${label}: no walker may stand on a track`);
  for (const { at, id } of stepping) assert.ok(Math.abs(at[1]! - TRACK_Y - PLATFORM_OVER_TRACK) < 0.05, `${label}: ${id} stands on the platform`);
  const base = (await screenshot(cdp)).data;
  const trainPixels = await withoutActors(page, cdp, base, [train]);
  assert.ok(trainPixels >= 0.01, `${label}: the train must be visible, not hidden by the station (${trainPixels.toFixed(4)})`);
  const riderPixels = await withoutActors(page, cdp, base, stepping.map((item) => item.id!));
  assert.ok(riderPixels >= 0.002, `${label}: riders stepping off must be visible (${riderPixels.toFixed(4)})`);
  return stepping.map((item) => item.id!);
}

const pixels = (file: string): Buffer => PNG.sync.read(readFileSync(file)).data;

test("Centraal 08:15 platform captures", { skip: !driver, timeout: 600_000 }, async (t) => {
  await mkdir(outDir, { recursive: true });
  const site = await serveDist();
  t.onTestFinished(() => site.close());
  const browser = await launchChrome({ args: ["--use-mock-keychain", "--password-store=basic"] });
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport, reducedMotion: "reduce" });
  await page.clock.install();
  await page.addStyleTag({ content: CAPTURE_CSS });
  const cdp = await page.context().newCDPSession(page);
  const project = structuredClone(amsterdamSociety());
  project.liveSession = { ...project.liveSession, startMinute: 7 * 60 + 45, weather: false, speed: 20 };
  const pose = platformPose();
  await openWorldForCapture(page, site.origin + "/", project, {
    camera: { anchor: pose["cityAnchor"] as [number, number, number], yaw: pose["yaw"] as number, tilt: 0.3, zoom: 19 },
    waitRenderFrames: 10, look: "day", capture: "landing", readyTimeoutMs: 180_000,
  });
  const files: string[] = [], riders: string[][] = [];
  for (const { tick, name } of frames) {
    await playToTick(page, tick, 1600);
    await page.locator('.live-dock[aria-busy="false"]').waitFor({ timeout: 120_000 });
    assert.match(await page.locator(".live-time").textContent() ?? "", /08:1[56]/);
    await page.evaluate((detail) => window.dispatchEvent(new CustomEvent("noopolis:camera-pose", { detail })), pose);
    await paintCaptureLighting(page, 8 * 60 + 15);
    await waitFrames(page, 40);
    riders.push(await proveFrame(page, cdp, `frame ${name}`));
    const file = path.join(outDir, `centraal-platform-0815-${name}.png`);
    await page.screenshot({ path: file });
    files.push(file);
  }
  const [a, b] = files.map(pixels);
  let moved = 0;
  for (let i = 0; i < a!.length; i += 16) if (Math.abs(a![i]! - b![i]!) + Math.abs(a![i + 1]! - b![i + 1]!) >= 40) moved++;
  assert.ok(moved > 200, `the riders must move between the frames (${moved})`);
  assert.notDeepEqual(riders[0], riders[1], "the frames must show riders at different steps");
});
