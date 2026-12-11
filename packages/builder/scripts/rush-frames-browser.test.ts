// Morning rush on the three real transit cities, 07:25 to 07:45 at 60x, with the camera
// dragged the whole way. A displayed frame also waits for the screen, so the limits are the main-thread work
// inside each animation callback: p95 under 16.7 ms, none over 33 ms, and no long task over 100 ms.
// NOOPOLIS_CPU_THROTTLE slows those callbacks by the same rate, so the work budget scales with it. The long
// task cap does not: a throttled healthy rush records none. The old farthest-point plaza layout (e0352cec9)
// spends hundreds of milliseconds in one callback.
import assert from "node:assert/strict";
import type { Page } from "playwright-core";
import { test } from "vitest";
import { emptyWorkspace, type Society } from "@noopolis/model";
import { amsterdamSociety, berlinSociety, parisSociety } from "../src/simulation/cities/index.ts";
import { driver, launchChrome } from "./chrome-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

interface RushSample {
  work: number[];
  at: number[];
  gaps: number[];
  tasks: [number, number][];
}

declare global {
  interface Window {
    __rushBegin: () => void;
    __rushRead: () => RushSample;
  }
}

function percentile(values: number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1);
  return sorted[Math.max(0, index)] ?? 0;
}

async function arm(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const work = new Map<number, number>();
    const at = new Map<number, number>();
    const gaps: number[] = [];
    const tasks: [number, number][] = [];
    let open = false;
    let openedAt = 0;
    const native = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback: FrameRequestCallback) => native((time) => {
      const started = performance.now();
      const result = callback(time);
      if (open) {
        work.set(time, (work.get(time) ?? 0) + (performance.now() - started));
        at.set(time, performance.now() - openedAt);
      }
      return result;
    });
    let last = 0;
    const tick = (now: number) => {
      if (open && last) gaps.push(now - last);
      last = now;
      native(tick);
    };
    native(tick);
    new PerformanceObserver((list) => {
      if (!open) return;
      for (const entry of list.getEntries()) tasks.push([Math.round(entry.startTime), Math.round(entry.duration)]);
    }).observe({ type: "longtask", buffered: true });
    Object.assign(window, {
      __rushBegin: () => { open = true; openedAt = performance.now(); work.clear(); at.clear(); gaps.length = 0; tasks.length = 0; last = 0; },
      __rushRead: (): RushSample => ({ work: [...work.values()], at: [...at.values()], gaps: [...gaps], tasks: [...tasks] }),
    });
  });
}

async function clockMinutes(page: Page): Promise<number> {
  const text = await page.locator(".live-time").innerText();
  const match = /(\d{2}):(\d{2})/.exec(text);
  assert.ok(match, "the dock shows a clock, got " + text);
  return Number(match[1]) * 60 + Number(match[2]);
}

async function jumpTo(page: Page, time: string): Promise<void> {
  await page.getByRole("button", { name: "Show session activity" }).click();
  await page.locator(".activity-time-chip").click();
  await page.locator(".activity-time-input").fill(time);
  await page.locator(".activity-jump-btn").click();
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  const target = hours * 60 + minutes;
  await page.waitForFunction((want) => {
    const dock = document.querySelector<HTMLElement>(".live-dock");
    if (dock?.getAttribute("aria-busy") !== "false") return false;
    const match = /(\d{2}):(\d{2})/.exec(dock.querySelector(".live-time")?.textContent ?? "");
    if (!match) return false;
    const minute = Number(match[1]) * 60 + Number(match[2]);
    return minute >= want - 1 && minute <= want + 2;
  }, target, { timeout: 120000 });
}

const throttle = Math.max(1, Number(process.env.NOOPOLIS_CPU_THROTTLE) || 1);
const workP95Limit = 16.7 * throttle;
const workMaxLimit = 33 * throttle;

async function dragUntil(page: Page, minute: number): Promise<void> {
  const box = await page.locator("#orbit").boundingBox();
  assert.ok(box, "the view has a canvas");
  const pane = page.locator(".orbit-pane");
  const before = await pane.getAttribute("data-camera");
  await page.evaluate(() => window.__rushBegin());
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  let step = 0;
  while (await clockMinutes(page) < minute) {
    step += 1;
    const dx = Math.sin(step / 7) * 90;
    const dy = Math.cos(step / 5) * 36;
    await page.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy);
    const over = await page.evaluate((limit) => {
      const sample = window.__rushRead();
      return sample.work.some((ms) => ms >= limit) || sample.tasks.some((task) => task[1] > 100);
    }, workMaxLimit);
    if (over) break;
  }
  await page.mouse.up();
  assert.notEqual(await pane.getAttribute("data-camera"), before, "the drag moves the camera");
  assert.ok(step > 0, "the clock was already past the rush");
}

function report(sample: RushSample): string {
  const workP95 = percentile(sample.work, 0.95);
  const workMax = Math.max(...sample.work);
  const gapP95 = percentile(sample.gaps, 0.95);
  const gapMax = Math.max(...sample.gaps);
  const long = sample.tasks.filter((task) => task[1] > 100);
  const maxAt = sample.at[sample.work.indexOf(workMax)] ?? 0;
  return JSON.stringify({
    frames: sample.work.length,
    workP95: Math.round(workP95 * 10) / 10,
    workMax: Math.round(workMax * 10) / 10,
    maxAtMs: Math.round(maxAt),
    gapP95: Math.round(gapP95 * 10) / 10,
    gapMax: Math.round(gapMax * 10) / 10,
    long: long.length,
    longest: long.reduce((max, task) => Math.max(max, task[1]), 0),
  });
}

async function rush(page: Page, project: Society): Promise<RushSample> {
  const url = new URL("../dist/offline.html?page=canvas&project=" + project.id + "#world", import.meta.url);
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });
  await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 90000 });
  await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached", timeout: 90000 });
  await jumpTo(page, "07:25");
  await page.getByRole("region", { name: "Session activity" }).getByRole("radio", { name: /^60×/ }).click();
  await page.getByRole("button", { name: "Close session panel" }).click();
  const play = page.getByRole("button", { name: "Play live simulation" });
  if (await play.count()) await play.click();
  await dragUntil(page, 7 * 60 + 45);
  const sample = await page.evaluate((): RushSample => window.__rushRead());
  const over = sample.work.some((ms) => ms >= workMaxLimit) || sample.tasks.some((task) => task[1] > 100);
  assert.ok(over || await clockMinutes(page) >= 7 * 60 + 45, "the clock never reached 07:45");
  return sample;
}

function limits(sample: RushSample, label: string): void {
  const text = label + " " + report(sample);
  assert.ok(percentile(sample.work, 0.95) < workP95Limit, text);
  assert.ok(Math.max(...sample.work) < workMaxLimit, text);
  assert.deepEqual(sample.tasks.filter((task) => task[1] > 100), [], text);
  assert.ok(sample.work.length > 30, text);
}

// Measured on an M-series Mac: Amsterdam 25 s, Berlin 25 s, Paris 34 s from navigation through 07:45.
// At a 4x CPU throttle the same window is about two minutes, so the limit stays under three.
for (const [name, society] of [
  ["Amsterdam", amsterdamSociety],
  ["Berlin", berlinSociety],
  ["Paris", parisSociety],
] as const) {
  test(name + " morning rush keeps main-thread frame work under 16.7 ms", { skip: !driver, timeout: 180000 }, async (t) => {
    const browser = await launchChrome();
    t.onTestFinished(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await arm(page);
    limits(await rush(page, society()), name);
    assert.deepEqual(errors, []);
  });
}
