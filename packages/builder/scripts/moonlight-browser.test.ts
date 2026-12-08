// Moon ephemeris verification shots and rAF guard at 1440x900 for Amsterdam night skies.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "vitest";
import { emptyWorkspace } from "@noopolis/model";
import type { Page } from "playwright-core";
import { amsterdamSociety } from "../src/simulation/catalog/index.ts";
import { CAPTURE_CSS, paintCaptureLighting, waitFrames } from "./capture-helpers.ts";
import { driver, launchChrome } from "./chrome-driver.ts";
import { serveDist } from "./static-site-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

const viewport = { width: 1440, height: 900 };
const outDir = path.resolve(new URL("../../../.local/moonlight/", import.meta.url).pathname);
const pose = { cityAnchor: [-252, 16, -64], yaw: -0.14, tilt: 0.24, zoom: 14.5 };
interface RafBench { medianMs: number; p95Ms: number; samples: number }

function nightProject(phase: "full" | "new") {
  const project = amsterdamSociety();
  const minute = phase === "full" ? 22 * 60 : 20 * 60;
  // Calendar days aligned with moon-position.test.ts (Jan 29 near-full, Jan 18 new).
  const day = phase === "full" ? 28 : 17;
  project.liveSession = { ...project.liveSession, speed: 1, startMinute: minute };
  project.liveWeather = { mode: "climate", preset: "temperate", day };
  return { project, minute };
}

async function openNight(
  page: Page,
  origin: string,
  look: "current" | "detailed" | "pixel",
  phase: "full" | "new",
): Promise<void> {
  const { project, minute } = nightProject(phase);
  await page.addInitScript((payload) => {
    sessionStorage.setItem("noopolis.view.v2." + payload.id, JSON.stringify({
      view: "3d", cityVersion: 2, canvasLayout: 2, selected: payload.id, focus: payload.id,
      cityTourSeen: true, hideDistrictTitles: true,
      cityAnchor: payload.pose.cityAnchor,
      yaw: payload.pose.yaw,
      tilt: payload.pose.tilt,
      zoom: payload.pose.zoom,
    }));
  }, { id: project.id, pose });
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  const url = `${origin}canvas/?project=${encodeURIComponent(project.id)}&quality=high&look=${look}&capture=landing#world`;
  await openWithWorkspace(page, url, { ...emptyWorkspace(), active: project.id, societies: [project] });
  try {
    await page.locator(".orbit-pane[data-live-tick], .orbit-pane[data-world-layer=\"meshes\"]").first().waitFor({ timeout: 180_000 });
  } catch (error) {
    const body = await page.locator("body").innerText().catch(() => "");
    throw new Error(`world pane missing: ${errors.join(" | ") || body.slice(0, 200)}`, { cause: error });
  }
  const pause = page.getByRole("button", { name: "Pause live simulation" });
  if (await pause.count()) await pause.click();
  await page.addStyleTag({ content: CAPTURE_CSS });
  await paintCaptureLighting(page, minute);
  await page.locator('.orbit-pane[data-day-phase="night"]').waitFor({ timeout: 120_000 });
  await page.evaluate((detail) => {
    window.dispatchEvent(new Event("resize"));
    window.dispatchEvent(new CustomEvent("noopolis:camera-pose", { detail }));
  }, pose);
  await waitFrames(page, look === "detailed" ? 72 : 48);
}

async function rafPanBench(page: Page): Promise<RafBench> {
  return page.evaluate(async () => {
    const deltas: number[] = [];
    let pan = 0;
    let last = performance.now();
    await new Promise<void>((done) => {
      let frames = 0;
      const step = () => {
        pan += 1;
        window.dispatchEvent(new CustomEvent("noopolis:camera-pose", {
          detail: { orbitPan: { x: pan * 9, y: pan * 2.5 } },
        }));
        const now = performance.now();
        if (frames > 0) deltas.push(now - last);
        last = now;
        frames++;
        if (frames > 120) { done(); return; }
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    deltas.sort((a, b) => a - b);
    const p95 = deltas[Math.floor(deltas.length * 0.95)] ?? deltas[deltas.length - 1]!;
    return { medianMs: deltas[Math.floor(deltas.length / 2)]!, p95Ms: p95, samples: deltas.length };
  });
}

test("raf pan stays at 60 fps with moonlight on all looks", { skip: !driver, timeout: 600_000 }, async (t) => {
  const browser = await launchChrome();
  const site = await serveDist();
  t.onTestFinished(async () => { await browser.close(); await site.close(); });
  const report: Record<string, RafBench> = {};
  for (const look of ["current", "detailed", "pixel"] as const) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
    try {
      await openNight(page, site.origin, look, "full");
      report[look] = await rafPanBench(page);
    } finally {
      await page.context().close();
    }
  }
  await mkdir(outDir, { recursive: true });
  await writeFile(path.join(outDir, "bench-raf.json"), `${JSON.stringify(report, null, 2)}\n`);
  for (const look of ["current", "detailed", "pixel"] as const) {
    const r = report[look]!;
    assert.ok(r.medianMs <= 16.75, `${look} median ${r.medianMs.toFixed(2)} ms`);
    assert.ok(r.p95Ms <= 22, `${look} p95 ${r.p95Ms.toFixed(2)} ms`);
  }
});

test("Amsterdam night reference shots: near-full moon vs new moon", { skip: !driver, timeout: 600_000 }, async (t) => {
  const browser = await launchChrome();
  const site = await serveDist();
  t.onTestFinished(async () => { await browser.close(); await site.close(); });
  await mkdir(outDir, { recursive: true });
  for (const phase of ["full", "new"] as const) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
    const file = path.join(outDir, `amsterdam-night-${phase}-moon.png`);
    try {
      await openNight(page, site.origin, "current", phase);
      const hasMoon = await page.locator(".map-stage.has-world-moon").count();
      if (phase === "full") assert.ok(hasMoon > 0, "full moon night shows sky disc");
      else assert.equal(hasMoon, 0, "new moon night hides sky disc");
      await page.screenshot({ path: file, fullPage: false });
    } finally {
      await page.context().close();
    }
  }
});