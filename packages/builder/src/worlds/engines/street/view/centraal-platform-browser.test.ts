// Headless proof shots of a train at Amsterdam Centraal's Sprinter platform: stopped with riders stepping off onto it
// in two frames, and nobody on the tracks (NOOPOLIS_LIVE_ARTIFACTS). Which train carries riders shifts with the
// commute, so the test takes the first one that stands at the platform with riders getting off.
import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { PNG } from "pngjs";
import { test } from "vitest";
import type { CDPSession, Page } from "playwright-core";
import { compileProject, emptyWorkspace, validateSociety, type Society } from "@noopolis/model";
import { amsterdamSociety } from "../../../../simulation/cities/index.ts";
import { engineModule, liveSessionFiles, sessionInput, type LiveSession, type SessionInput } from "../../../../simulation/live/index.ts";
import { driver, launchChrome } from "../../../../../scripts/chrome-driver.ts";
import { captureSimulationStep, readyTick } from "../../../../../scripts/time-driver.ts";
import { openWithWorkspace } from "../../../../../scripts/workspace-driver.ts";
import { trackUnder } from "../layout/centraal-tracks-test-support.ts";
import { PLATFORM_OVER_TRACK, TRACK_Y } from "../layout/city-map-levels.ts";
import { analyzeStationManifestBalance, assertStationManifestBalance, type ManifestStep } from "./centraal-manifest-test-support.ts";

const viewport = { width: 1440, height: 900 };
const startMinute = 7 * 60 + 45, ticksPerMinute = 4, lastTick = 160;
// Where the Sprinters stand at Centraal: the camera looks along this platform.
const stop = { x: 226.7, z: -269.7, heading: 0.5403 };
// The shot shows the world alone, without the editor around it.
const worldOnly = `.topbar, .rail, .workspace-sidebar, .outline-panel, .inspector, .world-hud, .map-dock, .gesture-hint,
  .add-wrap, .orbit-nodes, .orbit-pages, .city-minimap, .map-credit, .street-tooltip, #toast { display: none !important; }`;

interface Engine { createSession(input: SessionInput): LiveSession }

interface Arrival { tick: number; train: string; riders: Set<string> }

// Ticks at which a vehicle sets at least three riders down at Centraal, from the same session the page plays.
async function arrivals(project: Society): Promise<Arrival[]> {
  const { createSession } = (await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"))) as Engine;
  const input = sessionInput(compileProject(validateSociety(project), liveSessionFiles));
  input.settings.ticks = lastTick;
  const run = createSession(input), found: Arrival[] = [], steps: ManifestStep[] = [];
  for (let tick = 0; tick < lastTick && !run.done; tick++) {
    const off = new Map<string, Set<string>>();
    const step = run.step();
    steps.push({ tick: step.frame.tick, bodies: step.sample.bodies, events: step.events });
    for (const { kind, payload, actor } of step.events) {
      const { body, stop: at } = payload as { body?: unknown; stop?: unknown };
      if (kind !== "service.alighted" || at !== "centraal-station" || typeof body !== "string" || !actor) continue;
      const riders = off.get(body) ?? new Set<string>();
      riders.add(actor);
      off.set(body, riders);
    }
    for (const [train, riders] of off) if (riders.size >= 3) found.push({ tick: step.frame.tick, train, riders });
  }
  // Every Centraal arrival must balance inbound manifest = exits + genuine through-riders staying aboard.
  assertStationManifestBalance(analyzeStationManifestBalance(steps, "centraal-station", lastTick), "Centraal arrivals", lastTick - 20);
  return found;
}

const clockAt = (tick: number): string => {
  const minute = startMinute + Math.floor(tick / ticksPerMinute);
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
};

// Standing back on the platform beside the train, looking along it to the doors.
function platformPose(): Record<string, unknown> {
  const dx = Math.cos(stop.heading), dz = Math.sin(stop.heading);
  const x = stop.x + 3 * dz - 5 * dx, z = stop.z - 3 * dx - 5 * dz;
  return { cityAnchor: [x, 2.3, z], yaw: Math.atan2(x - stop.x, z - stop.z), tilt: 0.3, zoom: 19, captureFov: 55 };
}

interface Item { id?: string; mode?: string; surface?: string; x: number; y: number; at: number[]; stopped?: boolean }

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

const inner = (item: Item): boolean => {
  const { width, height } = clip ?? viewport;
  return item.x > width * 0.1 && item.x < width * 0.9 && item.y > height * 0.1 && item.y < height * 0.9;
};

// Whether `train` stands in view with at least three riders stepped out onto the platform.
async function standing(page: Page, { train, riders }: Arrival): Promise<boolean> {
  const items = await sample(page), body = items.find((item) => item.id === train);
  return !!body?.stopped && inner(body) && items.filter((item) => item.id && riders.has(item.id) && item.surface !== "carriage" && inner(item)).length >= 3;
}

async function proveFrame(page: Page, cdp: CDPSession, { train, riders }: Arrival, label: string): Promise<{ picture: PNG; riders: string[] }> {
  const items = await sample(page);
  const body = items.find((item) => item.id === train);
  assert.ok(body?.stopped && inner(body), `${label}: ${train} must stand at its platform in view (${JSON.stringify(body)})`);
  const stepping = items.filter((item) => item.id && riders.has(item.id) && item.surface !== "carriage" && inner(item));
  assert.ok(stepping.length >= 3, `${label}: riders must step off onto the platform (${stepping.length})`);
  const onTrack = items.filter(({ mode, surface, at }) => mode === "walk" && surface !== "carriage" && trackUnder(at[0]!, at[2]!) !== undefined);
  assert.deepEqual(onTrack.map(({ id, at }) => `${id} at ${at.map((n) => n.toFixed(2)).join(",")}`), [],
    `${label}: no walker may stand on a track`);
  for (const { id, at } of items.filter(({ mode, surface }) => mode === "walk" && surface === "carriage"))
    assert.ok(at[1]! >= TRACK_Y + PLATFORM_OVER_TRACK - 0.05, `${label}: carriage rider ${id} must stand on a carriage floor, not the rails (${at[1]!.toFixed(2)})`);
  for (const { at, id } of stepping) assert.ok(Math.abs(at[1]! - TRACK_Y - PLATFORM_OVER_TRACK) < 0.05, `${label}: ${id} stands on the platform`);
  const picture = await shot(cdp);
  const trainPixels = await pixelsOf(page, cdp, picture, [train]);
  assert.ok(trainPixels >= 0.01, `${label}: the train must be visible, not hidden by the station (${trainPixels.toFixed(4)})`);
  const riderPixels = await pixelsOf(page, cdp, picture, stepping.map((item) => item.id!));
  assert.ok(riderPixels >= 0.002, `${label}: riders stepping off must be visible (${riderPixels.toFixed(4)})`);
  return { picture, riders: stepping.map((item) => item.id!) };
}

test("Centraal platform captures of a train setting riders down", { skip: !driver, timeout: 600_000 }, async (t) => {
  // A fresh folder by default: a fixed one in /tmp belongs to whichever user ran first on a shared machine.
  const outDir = process.env.NOOPOLIS_LIVE_ARTIFACTS ?? await mkdtemp(path.join(tmpdir(), "noopolis-station-doors-"));
  await mkdir(outDir, { recursive: true });
  const browser = await launchChrome({ args: ["--use-mock-keychain", "--password-store=basic"] });
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport, reducedMotion: "reduce" });
  const cdp = await page.context().newCDPSession(page);
  const project = structuredClone(amsterdamSociety());
  project.liveSession = { ...project.liveSession, startMinute, weather: false, speed: 20 };
  const candidates = await arrivals(project);
  const pose = platformPose();
  const view = { view: "3d", cityVersion: 2, canvasLayout: 2, focus: project.id, outline: false, inspectorOpen: false,
    cityTourSeen: true, hideDistrictTitles: true, cityAnchor: pose["cityAnchor"], yaw: pose["yaw"], tilt: 0.3, zoom: 19 };
  const quality = process.env.NOOPOLIS_SWIFTSHADER ? "&lighting=standard" : "&quality=high";
  const url = new URL(`../../../../../dist/offline.html?page=canvas&project=${project.id}${quality}&look=day&capture=landing#world`, import.meta.url);
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] },
    { ["noopolis.view.v2." + project.id]: JSON.stringify(view) });
  await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 180_000 });
  await page.addStyleTag({ content: worldOnly });
  const box = await page.locator("#orbit").boundingBox();
  assert.ok(box, "the world has a canvas");
  clip = { ...box, scale: 1 };
  const settle = async (tick: number, fraction = 1): Promise<void> => {
    await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached", timeout: 120_000 });
    const from = Number(await readyTick(page).getAttribute("data-capture-ready-tick"));
    assert.ok(from <= tick, "capture must not advance past the candidate train");
    for (let at = from; at < tick; at++) await captureSimulationStep(page);
    assert.equal(Number(await readyTick(page).getAttribute("data-capture-ready-tick")), tick);
    assert.match(await page.locator(".live-time").textContent() ?? "", new RegExp(clockAt(tick)));
    await page.evaluate((detail) => window.dispatchEvent(new CustomEvent("noopolis:camera-pose", { detail })), pose);
    const minute = startMinute + Math.floor(tick / ticksPerMinute);
    await page.evaluate((detail) => window.dispatchEvent(new CustomEvent("noopolis:capture-frame", { detail })), { fraction, minute });
    await page.waitForFunction(() => document.querySelector(".orbit-pane")?.getAttribute("data-map-tiles-pending") === "0", undefined, { timeout: 120_000 });
    await frameDone(page, process.env.NOOPOLIS_SWIFTSHADER ? 6 : 40);
    await dock(page, false);
  };
  // Doors open over DOOR_TICKS and riders rise and walk the aisle before stepping out onto the platform mid-dwell.
  // With working multi-mode transfers, Sprinter tick 26 gains 9 boarding riders alongside its 16 seated alightings
  // (1,081 total alightings vs 840), raising secondsScale (1.6 to 1.8) so the doorway crossing wave finishes between
  // render ticks +0.80 and +0.95; scan the dwell at finer steps and capture a second frame 0.25 ticks later.
  const scanPoints: readonly [number, number][] = [[1, 0.75], [1, 0.85], [1, 0.9], [2, 0.05], [2, 0.25]];
  let chosen: Arrival | undefined, firstPoint: [number, number] | undefined;
  for (const candidate of candidates) {
    for (const [offset, fraction] of scanPoints) {
      const targetTick = candidate.tick + offset;
      const currentTick = Number(await readyTick(page).getAttribute("data-capture-ready-tick"));
      if (targetTick < currentTick) continue;
      await settle(targetTick, fraction);
      if (await standing(page, candidate)) { chosen = candidate; firstPoint = [offset, fraction]; break; }
      await dock(page, true);
    }
    if (chosen) break;
  }
  assert.ok(chosen && firstPoint, `a train must set riders down at the platform by ${clockAt(lastTick)} (${candidates.map(c => c.train + "@" + c.tick + ": " + c.riders.size).join(", ")})`);
  const [firstOffset, firstFraction] = firstPoint;
  const secondPoint: [number, number] = [firstOffset + Math.floor(firstFraction + 0.25), Number(((firstFraction + 0.25) % 1).toFixed(2))];
  const shots: { picture: PNG; riders: string[] }[] = [];
  for (const [point, name] of [[firstPoint, "a"], [secondPoint, "b"]] as const) {
    if (name === "b") await settle(chosen.tick + point[0], point[1]);
    const proven = await proveFrame(page, cdp, chosen, `frame ${name} (${chosen.train} at ${clockAt(chosen.tick + point[0])})`);
    await dock(page, true);
    await writeFile(path.join(outDir, `centraal-platform-${name}.png`), PNG.sync.write(proven.picture));
    shots.push(proven);
  }
  const [a, b] = shots.map((s) => s.picture.data);
  let moved = 0;
  for (let i = 0; i < a!.length; i += 16) if (Math.abs(a![i]! - b![i]!) + Math.abs(a![i + 1]! - b![i + 1]!) >= 40) moved++;
  assert.ok(moved > 200, `the riders must move between the frames (${moved})`);
  assert.notDeepEqual(shots[0]!.riders, shots[1]!.riders, "the frames must show riders at different steps");
});
