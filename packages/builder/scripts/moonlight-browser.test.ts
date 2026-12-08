// Moon ephemeris verification shots and rAF guard at 1440x900 for Amsterdam night skies.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "vitest";
import type { Page } from "playwright-core";
import { amsterdamSociety } from "../src/simulation/catalog/index.ts";
import { CAPTURE_CSS, openWorldForCapture, paintCaptureLighting, waitFrames } from "./capture-helpers.ts";
import { driver, launchChrome } from "./chrome-driver.ts";
import {
  cameraForMoonShot,
  ephemerisAt,
  meanCanvasLuminance,
  moonShotInstants,
  type MoonPhaseShot,
  weatherDayOffset,
} from "./moonlight-capture.ts";
import { serveDist } from "./static-site-driver.ts";

const viewport = { width: 1440, height: 900 };
const outDir = path.resolve(new URL("../../../.local/moonlight/", import.meta.url).pathname);
const READY_TIMEOUT_MS = 180_000;

interface RafBench { medianMs: number; p95Ms: number; samples: number }

interface MoonDisc {
  visible: boolean;
  phase: number;
  xPct: number;
  yPct: number;
}

function nightProject(phase: MoonPhaseShot) {
  const instant = moonShotInstants[phase];
  const project = amsterdamSociety();
  const minute = instant.hour * 60 + instant.minute;
  project.liveSession = { ...project.liveSession, speed: 1, startMinute: minute };
  project.liveWeather = { mode: "climate", preset: "temperate", day: weatherDayOffset(instant) };
  return { project, minute, instant };
}

async function readMoonDisc(page: Page): Promise<MoonDisc> {
  return page.evaluate(() => {
    const stage = document.querySelector<HTMLElement>(".map-stage");
    if (!stage?.classList.contains("has-world-moon")) return { visible: false, phase: 0, xPct: 0, yPct: 0 };
    const phase = Number.parseFloat(stage.style.getPropertyValue("--world-moon-phase") || "0");
    const xPct = Number.parseFloat(stage.style.getPropertyValue("--world-moon-x") || "0");
    const yPct = Number.parseFloat(stage.style.getPropertyValue("--world-moon-y") || "0");
    return { visible: true, phase, xPct, yPct };
  });
}

async function openNight(
  page: Page,
  origin: string,
  look: "current" | "detailed" | "pixel",
  phase: MoonPhaseShot,
): Promise<void> {
  const { project, minute, instant } = nightProject(phase);
  const ephem = ephemerisAt(instant);
  const camera = cameraForMoonShot(phase, ephem);
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  try {
    await openWorldForCapture(page, origin, project, {
      camera,
      look,
      capture: "landing",
      waitLiveTick: true,
      waitRenderFrames: 0,
      readyTimeoutMs: READY_TIMEOUT_MS,
    });
  } catch (error) {
    const body = await page.locator("body").innerText().catch(() => "");
    throw new Error(`world pane missing: ${errors.join(" | ") || body.slice(0, 200)}`, { cause: error });
  }
  const pause = page.getByRole("button", { name: "Pause live simulation" });
  if (await pause.count()) await pause.click();
  await page.addStyleTag({ content: CAPTURE_CSS });
  await paintCaptureLighting(page, minute);
  await page.locator('.orbit-pane[data-day-phase="night"]').waitFor({ timeout: READY_TIMEOUT_MS });
  if (phase !== "new") {
    const yaw = Math.atan2(ephem.direction[0], ephem.direction[2]);
    let aimed = camera;
    for (let tilt = 0.5; tilt <= 0.94; tilt += 0.04) {
      const candidate = { ...camera, yaw, tilt, captureFov: 46 };
      await page.evaluate((detail) => {
        window.dispatchEvent(new Event("resize"));
        window.dispatchEvent(new CustomEvent("noopolis:camera-pose", { detail }));
      }, candidate);
      await waitFrames(page, 12);
      const disc = await readMoonDisc(page);
      if (disc.visible && disc.yPct >= 8 && disc.yPct <= 46) {
        aimed = candidate;
        break;
      }
      if (disc.visible) aimed = candidate;
    }
    await page.evaluate((detail) => {
      window.dispatchEvent(new CustomEvent("noopolis:camera-pose", { detail }));
    }, aimed);
    await waitFrames(page, look === "detailed" ? 72 : 48);
    return;
  }
  await page.evaluate((detail) => {
    window.dispatchEvent(new Event("resize"));
    window.dispatchEvent(new CustomEvent("noopolis:camera-pose", { detail }));
  }, camera);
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

test("Amsterdam night reference shots: full, half and new moon", { skip: !driver, timeout: 600_000 }, async (t) => {
  const browser = await launchChrome();
  const site = await serveDist();
  t.onTestFinished(async () => { await browser.close(); await site.close(); });
  await mkdir(outDir, { recursive: true });
  const report: Record<string, unknown> = { shots: {} as Record<string, unknown> };
  const luminance: Record<MoonPhaseShot, number> = { full: 0, half: 0, new: 0 };
  for (const phase of ["full", "half", "new"] as const) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
    const instant = moonShotInstants[phase];
    const file = path.join(outDir, instant.file);
    try {
      await openNight(page, site.origin, "current", phase);
      const disc = await readMoonDisc(page);
      const ephem = ephemerisAt(instant);
      const litPercent = ephem.illuminated * 100;
      luminance[phase] = await meanCanvasLuminance(page);
      const shotReport = {
        label: instant.label,
        litPercent: Number(litPercent.toFixed(1)),
        elevation: Number(ephem.elevation.toFixed(1)),
        meanLuminance: Number(luminance[phase].toFixed(4)),
        moonDisc: disc.visible
          ? { phase: Number(disc.phase.toFixed(3)), xPct: Number(disc.xPct.toFixed(1)), yPct: Number(disc.yPct.toFixed(1)) }
          : null,
      };
      (report.shots as Record<string, unknown>)[phase] = shotReport;
      if (phase === "new") {
        assert.equal(disc.visible, false, "new moon night hides sky disc");
        assert.ok(ephem.illuminated < 0.02, `ephemeris marks new moon as dark (${litPercent.toFixed(1)}% lit)`);
      } else {
        assert.ok(disc.visible, `${phase} moon night shows sky disc in frame`);
        assert.ok(Math.abs(disc.phase - ephem.illuminated) < 0.08,
          `${phase} disc phase ${disc.phase.toFixed(2)} matches ephemeris ${ephem.illuminated.toFixed(2)}`);
        assert.ok(disc.yPct > 8 && disc.yPct < 50, `moon disc sits in the sky (${disc.yPct.toFixed(1)}% from top)`);
      }
      if (phase === "full") {
        assert.ok(ephem.illuminated > 0.97, `full moon is nearly 100% lit (${litPercent.toFixed(1)}%)`);
        assert.ok(disc.phase > 0.9, "full moon disc reads nearly full");
      }
      if (phase === "half") {
        assert.ok(ephem.illuminated > 0.48 && ephem.illuminated < 0.62,
          `first quarter illumination (${litPercent.toFixed(1)}%)`);
      }
      await page.screenshot({ path: file, fullPage: false });
    } finally {
      await page.context().close();
    }
  }
  assert.ok(luminance.full > luminance.new * 1.12,
    `full moon lights the scene more than new moon (full=${luminance.full.toFixed(4)}, new=${luminance.new.toFixed(4)})`);
  assert.ok(luminance.full > luminance.half,
    `full moon is brighter than first quarter (full=${luminance.full.toFixed(4)}, half=${luminance.half.toFixed(4)})`);
  await writeFile(path.join(outDir, "moonlight-report.json"), `${JSON.stringify(report, null, 2)}\n`);
});