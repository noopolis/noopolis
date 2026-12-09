// Headless proof shots of the 08:15 Sprinter at Amsterdam Centraal: stopped at its platform with riders stepping
// off onto it in both frames, and nobody on the tracks (NOOPOLIS_LIVE_ARTIFACTS).
import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { PNG } from "pngjs";
import { test } from "vitest";
import type { CDPSession, Page } from "playwright-core";
import { emptyWorkspace } from "@noopolis/model";
import { amsterdamSociety } from "../../../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../../../scripts/chrome-driver.ts";
import { playToTick } from "../../../../../scripts/time-driver.ts";
import { openWithWorkspace } from "../../../../../scripts/workspace-driver.ts";
import { trackUnder } from "../layout/centraal-tracks-test-support.ts";
import { PLATFORM_OVER_TRACK, TRACK_Y } from "../layout/city-map-levels.ts";

const viewport = { width: 1440, height: 900 };
// The Sprinter from Zaandam stands at Centraal from 08:15:30 (tick 122 of a 07:45 start at 15 s a tick) to 08:16.
const train = "line-sprinter-zaandam/1";
const frames = [{ tick: 122, name: "a" }, { tick: 123, name: "b" }] as const;
const stop = { x: 226.7, z: -269.7, heading: 0.5403 };
// The shot shows the world alone, without the editor around it.
const worldOnly = `.topbar, .rail, .workspace-sidebar, .outline-panel, .inspector, .world-hud, .view-dock, .stage-tools,
  .stage-bottom, .add-wrap, .orbit-nodes, .orbit-pages, .city-minimap, .map-credit, .street-tooltip, #toast { display: none !important; }`;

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

const frameDone = (page: Page, count: number): Promise<void> => page.evaluate((n) => new Promise<void>((done) => {
  let left = n;
  const step = (): void => { if (--left <= 0) done(); else requestAnimationFrame(step); };
  requestAnimationFrame(step);
}), count);

let clip: { x: number; y: number; width: number; height: number; scale: number } | undefined;
const shot = async (cdp: CDPSession): Promise<PNG> =>
  PNG.sync.read(Buffer.from((await cdp.send("Page.captureScreenshot", { format: "png", ...(clip && { clip }) })).data, "base64"));
const dock = (page: Page, shown: boolean): Promise<void> => page.evaluate((visibility) => {
  for (const el of document.querySelectorAll<HTMLElement>(".live-dock")) el.style.visibility = visibility;
}, shown ? "" : "hidden");

// The share of pixels that change when the actors are left out of the same frame: what of them is on screen.
async function pixelsOf(page: Page, cdp: CDPSession, base: PNG, ids: string[]): Promise<number> {
  await page.evaluate((detail) => window.dispatchEvent(new CustomEvent("noopolis:capture-hide-actors", { detail })), ids);
  await frameDone(page, 3);
  const hidden = await shot(cdp);
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("noopolis:capture-hide-actors", { detail: null })));
  await frameDone(page, 3);
  let changed = 0;
  for (let i = 0; i < base.data.length; i += 4) {
    if (Math.max(...[0, 1, 2].map((c) => Math.abs(base.data[i + c]! - hidden.data[i + c]!))) >= 30) changed++;
  }
  return changed / (base.width * base.height);
}

async function proveFrame(page: Page, cdp: CDPSession, label: string): Promise<{ picture: PNG; riders: string[] }> {
  const items = await sample(page);
  const { width, height } = clip ?? viewport;
  const inner = (item: Item): boolean => item.x > width * 0.1 && item.x < width * 0.9 && item.y > height * 0.1 && item.y < height * 0.9;
  const body = items.find((item) => item.id === train);
  assert.ok(body?.stopped && inner(body), `${label}: the Sprinter must stand at its platform in view (${JSON.stringify(body)})`);
  const stepping = items.filter((item) => item.id?.startsWith(`${train}.off.`) && inner(item));
  assert.ok(stepping.length >= 3, `${label}: riders must step off onto the platform (${stepping.length})`);
  const onTrack = items.filter(({ mode, at }) => mode === "walk" && trackUnder(at[0]!, at[2]!) !== undefined);
  assert.deepEqual(onTrack.map(({ id, at }) => `${id} at ${at.map((n) => n.toFixed(2)).join(",")}`), [],
    `${label}: no walker may stand on a track`);
  for (const { at, id } of stepping) assert.ok(Math.abs(at[1]! - TRACK_Y - PLATFORM_OVER_TRACK) < 0.05, `${label}: ${id} stands on the platform`);
  const picture = await shot(cdp);
  const trainPixels = await pixelsOf(page, cdp, picture, [train]);
  assert.ok(trainPixels >= 0.01, `${label}: the train must be visible, not hidden by the station (${trainPixels.toFixed(4)})`);
  const riderPixels = await pixelsOf(page, cdp, picture, stepping.map((item) => item.id!));
  assert.ok(riderPixels >= 0.002, `${label}: riders stepping off must be visible (${riderPixels.toFixed(4)})`);
  return { picture, riders: stepping.map((item) => item.id!) };
}

test("Centraal 08:15 platform captures", { skip: !driver, timeout: 600_000 }, async (t) => {
  // A fresh folder by default: a fixed one in /tmp belongs to whichever user ran first on a shared machine.
  const outDir = process.env.NOOPOLIS_LIVE_ARTIFACTS ?? await mkdtemp(path.join(tmpdir(), "noopolis-station-doors-"));
  await mkdir(outDir, { recursive: true });
  const browser = await launchChrome({ args: ["--use-mock-keychain", "--password-store=basic"] });
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport, reducedMotion: "reduce" });
  await page.clock.install();
  const cdp = await page.context().newCDPSession(page);
  const project = structuredClone(amsterdamSociety());
  project.liveSession = { ...project.liveSession, startMinute: 7 * 60 + 45, weather: false, speed: 20 };
  const pose = platformPose();
  const view = { view: "3d", cityVersion: 2, canvasLayout: 2, focus: project.id, outline: false, inspectorOpen: false,
    cityTourSeen: true, hideDistrictTitles: true, cityAnchor: pose["cityAnchor"], yaw: pose["yaw"], tilt: 0.3, zoom: 19 };
  const url = new URL(`../../../../../dist/offline.html?page=canvas&project=${project.id}&quality=high&look=day&capture=landing#world`, import.meta.url);
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] },
    { ["noopolis.view.v2." + project.id]: JSON.stringify(view) });
  await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 180_000 });
  await page.addStyleTag({ content: worldOnly });
  const box = await page.locator("#orbit").boundingBox();
  assert.ok(box, "the world has a canvas");
  clip = { ...box, scale: 1 };
  const shots: { picture: PNG; riders: string[] }[] = [];
  for (const { tick, name } of frames) {
    await playToTick(page, tick, 1600);
    await page.locator('.live-dock[aria-busy="false"]').waitFor({ timeout: 120_000 });
    assert.match(await page.locator(".live-time").textContent() ?? "", /08:1[56]/);
    await page.evaluate((detail) => window.dispatchEvent(new CustomEvent("noopolis:camera-pose", { detail })), pose);
    await page.evaluate(() => window.dispatchEvent(new CustomEvent("noopolis:capture-frame", { detail: { fraction: 1, minute: 8 * 60 + 15 } })));
    await page.waitForFunction(() => document.querySelector(".orbit-pane")?.getAttribute("data-map-tiles-pending") === "0", undefined, { timeout: 120_000 });
    await frameDone(page, 40);
    await dock(page, false);
    const proven = await proveFrame(page, cdp, `frame ${name}`);
    await dock(page, true);
    await writeFile(path.join(outDir, `centraal-platform-0815-${name}.png`), PNG.sync.write(proven.picture));
    shots.push(proven);
  }
  const [a, b] = shots.map((s) => s.picture.data);
  let moved = 0;
  for (let i = 0; i < a!.length; i += 16) if (Math.abs(a![i]! - b![i]!) + Math.abs(a![i + 1]! - b![i + 1]!) >= 40) moved++;
  assert.ok(moved > 200, `the riders must move between the frames (${moved})`);
  assert.notDeepEqual(shots[0]!.riders, shots[1]!.riders, "the frames must show riders at different steps");
});
