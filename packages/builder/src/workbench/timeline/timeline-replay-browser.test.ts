// Scrubbing the timeline back and letting go replays the recorded session: the world draws the tick that was live at
// that time, with every agent where the live run had it, read-only, and Back to live returns to the untouched run.
// The dock's one play state drives the replay: Play moves it on at once at the chosen speed, letting go while playing
// plays on from there, and on reaching now the live run takes over at the same tick, with no jump. An edit leaves it.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import path from "node:path";
import type { Page } from "playwright-core";
import { test } from "vitest";
import { emptyWorkspace } from "@noopolis/model";
import { amsterdamSociety } from "../../simulation/cities/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { painted } from "../../../scripts/time-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";

const SHOT_DIR = process.env["NOOPOLIS_SHOT_DIR"];

type Places = Record<string, string>;
interface Seen { minute: number; agents: Places }
declare global {
  interface Window { __live: Record<number, Seen>; __replayed: Record<number, Places>; __shownTicks: number[] }
}

// Where every agent is in a frame: its place, or the trip it is on and how far along.
async function watchFrames(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const where = (agents: { id: string; place?: string; from?: string; to?: string; progress?: number }[]): Record<string, string> =>
      Object.fromEntries(agents.map((a) => [a.id, a.place ?? `${a.from}>${a.to}@${a.progress}`]));
    window.__live = {};
    window.__replayed = {};
    const Native = window.Worker;
    window.Worker = class extends Native {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        this.addEventListener("message", ({ data }: MessageEvent) => {
          if (options?.name === "Noopolis world" && data?.type === "frame" && !data.sought)
            window.__live[data.frame.tick] = { minute: data.localMinute, agents: where(data.frame.agents) };
          if (options?.name === "Noopolis session recording" && data?.found) {
            const row = JSON.parse(data.found.line);
            window.__replayed[row.tick] = where(row.frame.agents);
          }
        });
      }
    };
  });
}

// Every tick the world draws from now on, in order.
async function watchShownTicks(page: Page): Promise<void> {
  await page.evaluate(() => {
    const pane = document.querySelector<HTMLElement>(".orbit-pane")!;
    const ticks = window.__shownTicks = [Number(pane.dataset["liveTick"])];
    const note = (value: string | null | undefined): void => { if (value && Number(value) !== ticks.at(-1)) ticks.push(Number(value)); };
    new MutationObserver((records) => {
      for (const record of records) note(record.oldValue);
      note(pane.dataset["liveTick"]);
    }).observe(pane, { attributes: true, attributeFilter: ["data-live-tick"], attributeOldValue: true });
  });
}

// Drags the playhead from now to `back` minutes before it and lets go.
async function dropBack(page: Page, back: number): Promise<void> {
  const [hours, minutes] = (await page.locator(".tl-clock").textContent())!.trim().split(":").map(Number);
  const now = hours! * 60 + minutes!;
  const rail = (await page.locator(".tl-hero-rail-wrap").boundingBox())!;
  const xOf = (minute: number): number => rail.x + rail.width * (minute + 0.1) / 1439;
  await page.mouse.move(xOf(now), rail.y + rail.height / 2);
  await page.mouse.down();
  await page.mouse.move(xOf(now - back), rail.y + rail.height / 2, { steps: 6 });
  await page.mouse.up();
}

const bannerTick = async (page: Page): Promise<number> => Number(await page.locator(".live-replay-banner").getAttribute("data-replay-tick"));
const replayPast = (page: Page, n: number, timeout = 30_000): Promise<unknown> => page.waitForFunction((at) =>
  Number(document.querySelector(".live-replay-banner")?.getAttribute("data-replay-tick")) > at, n, { timeout });
const paneTick = async (page: Page): Promise<number> => Number(await page.locator(".orbit-pane").getAttribute("data-live-tick"));
const dockTick = async (page: Page): Promise<number> => Number(await page.locator(".live-dock").getAttribute("data-live-tick"));

// Opens the city paused at the chosen speed, watching its frames.
async function openCity(browser: Awaited<ReturnType<typeof launchChrome>>, errors: string[]): Promise<Page> {
  const project = amsterdamSociety();
  // Cities open at 1x; this check needs the city to move at 60x.
  project.liveSession = { ...project.liveSession, speed: 60 };
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, offline: true });
  await page.emulateMedia({ colorScheme: "dark" });
  page.on("pageerror", (err) => errors.push(err.message));
  await watchFrames(page);
  const url = new URL("../../../dist/offline.html?page=canvas&project=" + project.id + "#world", import.meta.url);
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });
  await settled(page);
  return page;
}

// The world drawn and its run paused and idle.
async function settled(page: Page): Promise<void> {
  await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 90_000 });
  const pause = page.getByRole("button", { name: "Pause live simulation", exact: true });
  if (await pause.isVisible()) await pause.click();
  await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached", timeout: 90_000 });
}

// Picks a time in Session activity's clock and jumps there.
async function pickTime(page: Page, time: string): Promise<void> {
  if (!await page.locator(".activity-time-chip").isVisible()) await page.getByRole("button", { name: "Show session activity" }).click();
  await page.locator(".activity-time-chip").click();
  await page.locator(".activity-time-input").fill(time);
  await page.locator(".activity-jump-btn").click();
}

const clockText = (minute: number): string => [Math.floor(minute / 60) % 24, minute % 60].map((part) => String(part).padStart(2, "0")).join(":");

test("dropping the timeline in the past replays the recorded city, and Back to live returns to the run", { skip: !driver, timeout: 240_000 }, async (t) => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const errors: string[] = [];
  const page = await openCity(browser, errors);

  // Morning, when the city moves continuously: jump to 07:35, let it go 60 ticks (15 minutes), then pause it.
  await page.getByRole("button", { name: "Show session activity" }).click();
  await page.locator(".activity-time-chip").click();
  await page.locator(".activity-time-input").fill("07:35");
  await page.locator(".activity-jump-btn").click();
  await page.waitForFunction(() => {
    const dock = document.querySelector<HTMLElement>(".live-dock");
    return dock?.getAttribute("aria-busy") === "false" && /^07:3\d/.test(dock.querySelector(".live-time")?.textContent ?? "");
  }, undefined, { timeout: 120_000 });
  await page.getByRole("button", { name: "Close session panel" }).click();
  const start = await dockTick(page);
  const play = page.getByRole("button", { name: "Play live simulation" });
  if (await play.count()) await play.click();
  await page.waitForFunction((n) => Number(document.querySelector<HTMLElement>(".live-dock")?.dataset["liveTick"]) >= n, start + 60, { timeout: 120_000 });
  await page.getByRole("button", { name: "Pause live simulation" }).first().click();
  await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached" });
  await painted(page);
  const live = await dockTick(page);
  await page.getByRole("button", { name: "Show full timeline", exact: true }).click();
  await page.locator(".timeline-drawer").waitFor({ state: "visible" });
  await painted(page);
  if (SHOT_DIR) { mkdirSync(SHOT_DIR, { recursive: true }); await page.screenshot({ path: path.join(SHOT_DIR, "replay-before-live.png") }); }

  // The whole minute ten minutes back: drag the playhead there and let go.
  const frames = await page.evaluate(() => window.__live);
  const liveMinute = frames[live]!.minute;
  const target = Math.floor(liveMinute) - 10;
  const rail = (await page.locator(".tl-hero-rail-wrap").boundingBox())!;
  const xOf = (minute: number): number => rail.x + rail.width * (minute + 0.1) / 1439;
  await page.mouse.move(xOf(liveMinute), rail.y + rail.height / 2);
  await page.mouse.down();
  await page.mouse.move(xOf(target + 4), rail.y + rail.height / 2, { steps: 4 });
  await page.mouse.move(xOf(target), rail.y + rail.height / 2, { steps: 4 });
  await page.mouse.up();

  const banner = page.locator(".live-replay-banner");
  await banner.waitFor({ state: "visible", timeout: 20_000 });
  const tick = Number(await banner.getAttribute("data-replay-tick"));
  const expected = Number(Object.keys(frames).find((key) => frames[Number(key)]!.minute === target));
  assert.equal(tick, expected, `the replay shows the tick whose clock read ${target}`);
  await page.waitForFunction((n) => Number(document.querySelector<HTMLElement>(".orbit-pane")?.dataset["liveTick"]) === n, tick, { timeout: 20_000 });
  const replayed = await page.evaluate((n) => window.__replayed[n], tick);
  assert.deepEqual(replayed, frames[tick]!.agents, "every agent stands where the live run had it at that tick");
  assert.notDeepEqual(frames[tick]!.agents, frames[live]!.agents, "the city moved on since, so the check means something");
  assert.equal(await dockTick(page), live, "the live run waits at its own tick");
  await painted(page);
  if (SHOT_DIR) await page.screenshot({ path: path.join(SHOT_DIR, "replay-after-drop.png") });

  // Play moves the replay on at once at the chosen speed: at 1x a tick lasts 15 s, and the next lands within a read
  // (under a second here, 4x throttled included), as the live run's first step does, not a whole tick later.
  const speeds = page.getByRole("radiogroup", { name: "Playback speed" });
  await speeds.getByText("1×", { exact: true }).click();
  await banner.getByRole("button", { name: "Play replay" }).click();
  await replayPast(page, tick, 5_000);
  assert.equal(await bannerTick(page), tick + 1);
  await banner.getByRole("button", { name: "Pause replay" }).click();
  await speeds.getByText("60×", { exact: true }).click();
  // Back to live returns to the run where it was, still paused.
  await banner.getByRole("button", { name: "Back to live" }).click();
  await banner.waitFor({ state: "detached" });
  await page.waitForFunction((n) => Number(document.querySelector<HTMLElement>(".orbit-pane")?.dataset["liveTick"]) === n, live, { timeout: 20_000 });
  assert.equal(await paneTick(page), live);

  // Played up to now, the replay hands over to the live run, which plays on from the same tick: every tick drawn
  // follows the one before, with nothing skipped or drawn twice.
  await dropBack(page, 2);
  await banner.waitFor({ state: "visible", timeout: 20_000 });
  const from = await bannerTick(page);
  await watchShownTicks(page);
  await banner.getByRole("button", { name: "Play replay" }).click();
  await banner.waitFor({ state: "detached", timeout: 30_000 });
  await page.waitForFunction((n) => Number(document.querySelector<HTMLElement>(".live-dock")?.dataset["liveTick"]) >= n, live + 8, { timeout: 30_000 });
  const shownTicks = await page.evaluate(() => window.__shownTicks.filter((at, i, all) => i === 0 || at !== all[i - 1]));
  const tail = shownTicks.slice(shownTicks.indexOf(from));
  assert.deepEqual(tail, tail.map((_, i) => from + i), `the world drew ${shownTicks.join(", ")}`);
  assert.ok(tail.at(-1)! >= live + 8, "the live run plays on past where it waited");

  // Letting go in the past while playing plays on from there, the live run waiting at its tick.
  await dropBack(page, 5);
  await banner.waitFor({ state: "visible", timeout: 20_000 });
  // A live step already on its way when the playhead dropped may still land; after it the live run waits.
  await replayPast(page, await bannerTick(page) + 1);
  const waits = await dockTick(page);
  await replayPast(page, await bannerTick(page) + 2);
  assert.equal(await dockTick(page), waits, "the live run waits while the replay plays");
  await painted(page);
  if (SHOT_DIR) await page.screenshot({ path: path.join(SHOT_DIR, "replay-playing.png") });

  // An edit goes to the live run, at now: opening Edit world (an intervention in Measure, Systems) leaves the replay
  // for the live tick.
  await page.locator('[data-v33-tool="measure"]').click();
  await page.locator('[data-measure="systems"]').click();
  await page.locator('.v33-systems-panel [data-sys-card="interventions"]').click();
  await page.locator('.v33-systems-panel [data-sys-field="edit-world"]').click();
  await banner.waitFor({ state: "detached", timeout: 20_000 });
  await page.waitForFunction(() => {
    const pane = document.querySelector<HTMLElement>(".orbit-pane"), dock = document.querySelector<HTMLElement>(".live-dock");
    return !!dock && pane?.dataset["liveTick"] === dock.dataset["liveTick"];
  }, undefined, { timeout: 20_000 });
  assert.deepEqual(errors, []);
});

test("after a reload a time the run jumped past has no recording, and a recorded time beside it replays exactly", { skip: !driver, timeout: 240_000 }, async (t) => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const errors: string[] = [];
  const page = await openCity(browser, errors);
  // Jump the run to 07:00, past the morning before it, and play 15 minutes from there; the recording holds those.
  await pickTime(page, "07:00");
  await page.waitForFunction(() => {
    const dock = document.querySelector<HTMLElement>(".live-dock");
    return dock?.getAttribute("aria-busy") === "false" && /^07:0\d/.test(dock.querySelector(".live-time")?.textContent ?? "");
  }, undefined, { timeout: 120_000 });
  await page.getByRole("button", { name: "Close session panel" }).click();
  const start = await dockTick(page);
  const play = page.getByRole("button", { name: "Play live simulation" });
  if (await play.count()) await play.click();
  await page.waitForFunction((n) => Number(document.querySelector<HTMLElement>(".live-dock")?.dataset["liveTick"]) >= n, start + 60, { timeout: 120_000 });
  await page.getByRole("button", { name: "Pause live simulation" }).first().click();
  await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached" });
  const frames = await page.evaluate(() => window.__live);
  const ticks = Object.keys(frames).map(Number).sort((a, b) => a - b), landed = ticks.find((tick) => tick > start)!;
  const opened = frames[ticks[0]!]!.minute, from = Math.ceil(frames[landed]!.minute);
  // Twenty minutes before the jump landed lies in what it went past; five minutes after it was played.
  const skipped = from - 20, beside = from + 5;
  assert.ok(opened < skipped - 1 && !ticks.some((tick) => Math.abs(frames[tick]!.minute - skipped) < 2), `${clockText(skipped)} was jumped past`);
  const expected = Number(ticks.find((tick) => frames[tick]!.minute === beside));
  assert.ok(expected > landed, `${clockText(beside)} was played`);

  await page.reload();
  await settled(page);
  const live = await dockTick(page);
  await pickTime(page, clockText(skipped));
  await page.locator(".activity-seeking-status").filter({ hasText: `No recording at ${clockText(skipped)}: the run jumped past it.` }).waitFor({ timeout: 20_000 });
  assert.equal(await page.locator(".live-replay-banner").count(), 0, "no other moment stands in for it");
  assert.deepEqual([await paneTick(page), await dockTick(page)], [live, live], "the world stays where it was");

  await pickTime(page, clockText(beside));
  const banner = page.locator(".live-replay-banner");
  await banner.waitFor({ state: "visible", timeout: 20_000 });
  assert.equal(await bannerTick(page), expected, `the replay shows the tick whose clock read ${clockText(beside)}`);
  assert.equal(await page.locator(".activity-seeking-status").count(), 0, "the note goes once a recorded time shows");
  assert.equal(await dockTick(page), live, "the live run waits at its own tick");

  // Resetting from the replay: a cancelled reset leaves it as it was; a confirmed one leaves it at once for the new start.
  const reset = page.getByRole("button", { name: "Reset session", exact: true });
  const dialog = page.locator("dialog[open]");
  await reset.click();
  await dialog.waitFor();
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  assert.equal(await bannerTick(page), expected, "a cancelled reset keeps the replay");
  await reset.click();
  await dialog.getByRole("button", { name: "Reset session", exact: true }).click();
  await banner.waitFor({ state: "detached", timeout: 5_000 });
  await page.waitForFunction((before) => {
    const pane = document.querySelector<HTMLElement>(".orbit-pane"), dock = document.querySelector<HTMLElement>(".live-dock");
    return dock?.getAttribute("aria-busy") === "false" && pane?.dataset["liveTick"] === dock.dataset["liveTick"] && Number(dock.dataset["liveTick"]) < before;
  }, landed, { timeout: 60_000 });
  assert.ok(await dockTick(page) < landed, "the run starts again, before any tick of the old one");
  assert.deepEqual(errors, []);
});
