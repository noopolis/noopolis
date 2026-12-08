// Profiles Berlin morning-rush RAF work and attributes the worst paint phases.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import type { Page } from "playwright-core";
import { test } from "vitest";
import { emptyWorkspace } from "@noopolis/model";
import { berlinSociety } from "../src/simulation/catalog/index.ts";
import { driver, launchChrome } from "./chrome-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

interface BerlinProfileSample {
  work: number[];
  at: number[];
  profiles: { traffic: number; painter: number; districts: number; total: number }[];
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
    let open = false;
    let openedAt = 0;
    const native = window.requestAnimationFrame.bind(window);
    (window as { __rushProfile?: BerlinProfileSample["profiles"] }).__rushProfile = [];
    window.requestAnimationFrame = (callback: FrameRequestCallback) => native((time) => {
      const started = performance.now();
      const result = callback(time);
      if (open) {
        work.set(time, (work.get(time) ?? 0) + (performance.now() - started));
        at.set(time, performance.now() - openedAt);
      }
      return result;
    });
    Object.assign(window, {
      __rushBegin: () => {
        open = true;
        openedAt = performance.now();
        work.clear();
        at.clear();
        const prof = (window as { __rushProfile?: BerlinProfileSample["profiles"] }).__rushProfile;
        if (prof) prof.length = 0;
      },
      __rushProfileRead: (): BerlinProfileSample => ({
        work: [...work.values()],
        at: [...at.values()],
        profiles: [...((window as { __rushProfile?: BerlinProfileSample["profiles"] }).__rushProfile ?? [])],
      }),
    });
  });
}

async function jumpTo(page: Page, time: string): Promise<void> {
  await page.getByRole("button", { name: "Show session activity" }).click();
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

test("profile Berlin rush worst frame", { skip: !driver, timeout: 180000 }, async (t) => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await arm(page);
  const project = berlinSociety();
  const url = new URL("../dist/offline.html?page=canvas&project=" + project.id + "#world", import.meta.url);
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });
  await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 90000 });
  await jumpTo(page, "07:25");
  const play = page.getByRole("button", { name: "Play live simulation" });
  if (await play.count()) await play.click();
  const box = await page.locator("#orbit").boundingBox();
  assert.ok(box);
  await page.evaluate(() => window.__rushBegin());
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  for (let step = 0; step < 140; step++) {
    await page.mouse.move(box.x + box.width / 2 + Math.sin(step / 7) * 90, box.y + box.height / 2 + Math.cos(step / 5) * 36);
    await page.waitForTimeout(70);
  }
  await page.mouse.up();
  const sample = await page.evaluate(() => (window as unknown as { __rushProfileRead: () => BerlinProfileSample }).__rushProfileRead());
  const workMax = Math.max(...sample.work);
  const workP95 = percentile(sample.work, 0.95);
  const idx = sample.work.indexOf(workMax);
  const profile = sample.profiles[idx] ?? sample.profiles.reduce((best, row) => row.total > best.total ? row : best, sample.profiles[0] ?? { traffic: 0, painter: 0, districts: 0, total: 0 });
  const report = {
    frames: sample.work.length,
    workP95: Math.round(workP95 * 10) / 10,
    workMax: Math.round(workMax * 10) / 10,
    maxAtMs: Math.round(sample.at[idx] ?? 0),
    worstPaint: {
      traffic: Math.round(profile.traffic * 10) / 10,
      districts: Math.round(profile.districts * 10) / 10,
      painter: Math.round(profile.painter * 10) / 10,
      total: Math.round(profile.total * 10) / 10,
    },
  };
  writeFileSync("/tmp/berlin-rush-profile.json", JSON.stringify(report, null, 2) + "\n");
  assert.ok(workMax > 0);
});