// Moon ephemeris verification shots and rAF guard at 1440x900 for Amsterdam night skies.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "vitest";
import type { Page } from "playwright-core";
import { dayOfYear } from "../src/worlds/shared/layout/sun-position.ts";
import { lunarPosition } from "../src/worlds/shared/layout/moon-position.ts";
import { amsterdamSociety } from "../src/simulation/catalog/index.ts";
import { CAPTURE_CSS, openWorldForCapture, paintCaptureLighting, waitFrames } from "./capture-helpers.ts";
import { driver, launchChrome } from "./chrome-driver.ts";
import { serveDist } from "./static-site-driver.ts";

const AMSTERDAM = { lat: 52.3731, lon: 4.8929, timeZone: "Europe/Amsterdam" };
const viewport = { width: 1440, height: 900 };
const outDir = path.resolve(new URL("../../../.local/moonlight/", import.meta.url).pathname);
const pose = { cityAnchor: [-252, 16, -64] as const, yaw: -0.14, tilt: 0.24, zoom: 14.5 };
const READY_TIMEOUT_MS = 180_000;

type MoonPhaseShot = "full" | "half" | "new";

const moonShots: Record<MoonPhaseShot, { day: number; minute: number; file: string }> = {
  // liveWeather.day is calendar offset: streetSunContext uses day + 1 as day-of-year (Jan 29 -> 28, etc.).
  full: { day: dayOfYear(2026, 1, 29) - 1, minute: 22 * 60, file: "amsterdam-night-full-moon.png" },
  half: { day: dayOfYear(2026, 1, 24) - 1, minute: 22 * 60, file: "amsterdam-night-half-moon.png" },
  new: { day: dayOfYear(2026, 1, 18) - 1, minute: 20 * 60, file: "amsterdam-night-new-moon.png" },
};

interface RafBench { medianMs: number; p95Ms: number; samples: number }

interface MoonDisc {
  visible: boolean;
  phase: number;
  yPct: number;
}

function nightProject(phase: MoonPhaseShot) {
  const shot = moonShots[phase];
  const project = amsterdamSociety();
  project.liveSession = { ...project.liveSession, speed: 1, startMinute: shot.minute };
  project.liveWeather = { mode: "climate", preset: "temperate", day: shot.day };
  return { project, minute: shot.minute };
}

function expectedMoon(phase: MoonPhaseShot) {
  const shot = moonShots[phase];
  return lunarPosition({
    ...AMSTERDAM,
    dayOfYear: shot.day + 1,
    minute: shot.minute,
  });
}

async function readMoonDisc(page: Page): Promise<MoonDisc> {
  return page.evaluate(() => {
    const stage = document.querySelector<HTMLElement>(".map-stage");
    if (!stage?.classList.contains("has-world-moon")) return { visible: false, phase: 0, yPct: 0 };
    const phase = Number.parseFloat(stage.style.getPropertyValue("--world-moon-phase") || "0");
    const yPct = Number.parseFloat(stage.style.getPropertyValue("--world-moon-y") || "0");
    return { visible: true, phase, yPct };
  });
}

async function openNight(
  page: Page,
  origin: string,
  look: "current" | "detailed" | "pixel",
  phase: MoonPhaseShot,
): Promise<void> {
  const { project, minute } = nightProject(phase);
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  try {
    await openWorldForCapture(page, origin, project, {
      camera: pose,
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

test("Amsterdam night reference shots: full, half and new moon", { skip: !driver, timeout: 600_000 }, async (t) => {
  const browser = await launchChrome();
  const site = await serveDist();
  t.onTestFinished(async () => { await browser.close(); await site.close(); });
  await mkdir(outDir, { recursive: true });
  for (const phase of ["full", "half", "new"] as const) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
    const file = path.join(outDir, moonShots[phase].file);
    try {
      await openNight(page, site.origin, "current", phase);
      const disc = await readMoonDisc(page);
      const ephem = expectedMoon(phase);
      if (phase === "new") {
        assert.equal(disc.visible, false, "new moon night hides sky disc");
        assert.ok(ephem.illuminated < 0.02, "ephemeris marks new moon as dark");
      } else {
        assert.ok(disc.visible, `${phase} moon night shows sky disc`);
        assert.ok(Math.abs(disc.phase - ephem.illuminated) < 0.08,
          `${phase} disc phase ${disc.phase.toFixed(2)} matches ephemeris ${ephem.illuminated.toFixed(2)}`);
      }
      if (phase === "full") {
        assert.ok(ephem.elevation > 45, "near-full moon is high at night");
      }
      if (phase === "half") {
        assert.ok(ephem.elevation > 8 && ephem.elevation < 30, "half moon stays low in the sky");
        assert.ok(ephem.illuminated > 0.28 && ephem.illuminated < 0.42, "waxing half moon illumination");
      }
      await page.screenshot({ path: file, fullPage: false });
    } finally {
      await page.context().close();
    }
  }
});