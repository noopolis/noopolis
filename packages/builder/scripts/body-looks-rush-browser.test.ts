// Frame rate of the morning rush with a mixed crowd of body looks, measured, not asserted against a budget: it prints
// one line per city and camera (far overview, then zoomed in on the street) with frames per second and the main-thread
// work per frame. NOOPOLIS_BODY_MIX picks the world's mix ("human:0.7,dog:0.2,robot:0.1"); unset, the world keeps its
// robots; NOOPOLIS_STREET_ZOOM sets the street camera zoom (60). Nightly and by hand only (NOOPOLIS_GPU=1 on the 4090).
import assert from "node:assert/strict";
import type { Page } from "playwright-core";
import { test } from "vitest";
import { emptyWorkspace, type Society } from "@noopolis/model";
import { amsterdamSociety, berlinSociety, parisSociety } from "../src/simulation/cities/index.ts";
import { driver, launchChrome } from "./chrome-driver.ts";
import { painted } from "./time-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

interface Sample { work: number[]; gaps: number[] }
declare global {
  interface Window { __fpsBegin: () => void; __fpsRead: () => Sample }
}

// Lets the page run on its own for a while: the frame rate is measured on the wall clock, not the page clock.
const settle = (page: Page, ms: number): Promise<void> => page.evaluate((wait) => new Promise<void>((done) => { setTimeout(done, wait); }), ms);

const percentile = (values: number[], p: number): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1))] ?? 0;
};

async function arm(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const work = new Map<number, number>(), gaps: number[] = [];
    let open = false, last = 0;
    const native = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback: FrameRequestCallback) => native((time) => {
      const started = performance.now(), result = callback(time);
      if (open) work.set(time, (work.get(time) ?? 0) + performance.now() - started);
      return result;
    });
    const tick = (now: number): void => { if (open && last) gaps.push(now - last); last = now; native(tick); };
    native(tick);
    Object.assign(window, {
      __fpsBegin: () => { open = true; work.clear(); gaps.length = 0; last = 0; },
      __fpsRead: (): Sample => ({ work: [...work.values()], gaps: [...gaps] }),
    });
  });
}

function mixOf(text: string | undefined): Society["bodyLooks"] | undefined {
  if (!text) return undefined;
  return { mix: text.split(",").map((part) => {
    const [look = "", share = "0"] = part.split(":");
    return { look, share: Number(share) };
  }) } as Society["bodyLooks"];
}

async function jumpTo(page: Page, time: string): Promise<void> {
  await page.getByRole("button", { name: "Show session activity" }).click();
  await page.locator(".activity-time-chip").click();
  await page.locator(".activity-time-input").fill(time);
  await page.locator(".activity-jump-btn").click();
  await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached", timeout: 120000 });
}

async function measure(page: Page, seconds: number): Promise<string> {
  const box = await page.locator("#orbit").boundingBox();
  assert.ok(box);
  await page.evaluate(() => window.__fpsBegin());
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  const end = Date.now() + seconds * 1000;
  for (let step = 1; Date.now() < end; step++) {
    await page.mouse.move(box.x + box.width / 2 + Math.sin(step / 7) * 60, box.y + box.height / 2 + Math.cos(step / 5) * 24);
    await painted(page);
  }
  await page.mouse.up();
  const { work, gaps } = await page.evaluate(() => window.__fpsRead());
  const pane = page.locator(".orbit-pane");
  const mean = gaps.reduce((a, b) => a + b, 0) / Math.max(1, gaps.length);
  return JSON.stringify({
    fps: Math.round(1000 / mean * 10) / 10, gapP95: Math.round(percentile(gaps, .95) * 10) / 10, gapMax: Math.round(Math.max(...gaps)),
    workP95: Math.round(percentile(work, .95) * 10) / 10, workMax: Math.round(Math.max(...work)), frames: gaps.length,
    walkers: await pane.getAttribute("data-drawn-walkers"), bodies: await pane.getAttribute("data-drawn-walker-robots"),
    looks: await pane.getAttribute("data-drawn-body-looks"),
  });
}

// Opens the city at the morning rush and measures it: from the default overview, or with a street camera close
// enough that walkers are drawn as bodies (the same view state the Library screenshots use).
async function rush(society: () => Society, street: boolean): Promise<string> {
  const browser = await launchChrome();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await arm(page);
    const mix = mixOf(process.env["NOOPOLIS_BODY_MIX"]);
    const project = { ...society(), ...(mix && { bodyLooks: mix }) };
    if (street) {
      const view = { view: "3d", cityVersion: 2, canvasLayout: 2, focus: project.id, selected: project.rootGroupId || project.id,
        orbitPan: { x: 0, y: 0 }, cityTourSeen: true, cityAnchor: [0, 0, 0], yaw: .6, tilt: .42, zoom: Number(process.env["NOOPOLIS_STREET_ZOOM"] ?? 60) };
      await page.addInitScript(({ key, value }) => { sessionStorage.setItem(key, value); }, { key: "noopolis.view.v2." + project.id, value: JSON.stringify(view) });
    }
    const url = new URL("../dist/offline.html?page=canvas&project=" + project.id + "#world", import.meta.url);
    await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });
    await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 120000 });
    await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached" });
    await jumpTo(page, "07:30");
    const play = page.getByRole("button", { name: "Play live simulation" });
    if (await play.count()) await play.click();
    await settle(page, 3000);
    return await measure(page, 12);
  } finally {
    await browser.close();
  }
}

for (const [name, society] of [["Amsterdam", amsterdamSociety], ["Paris", parisSociety], ["Berlin", berlinSociety]] as const) {
  test(name + " rush frame rate with body looks", { skip: !driver, timeout: 400000 }, async () => {
    console.log("FPS", name, "far", await rush(society, false));
    console.log("FPS", name, "street", await rush(society, true));
  });
}
