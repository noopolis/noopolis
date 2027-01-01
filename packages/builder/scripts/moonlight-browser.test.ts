// Moon ephemeris verification shots and rAF guard at 1440x900 for Amsterdam night skies.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "vitest";
import type { Page } from "playwright-core";
import { amsterdamSociety } from "../src/simulation/cities/index.ts";
import { CAPTURE_CSS, openWorldForCapture, paintCaptureLighting, waitFrames } from "./capture-helpers.ts";
import { driver, launchChrome } from "./chrome-driver.ts";
import {
  meanCanvasLuminance,
  moonShotCamera,
  moonShotInstants,
  type MoonPhaseShot,
  weatherDayOffset,
} from "./moonlight-capture.ts";
import { serveDist } from "./static-site-driver.ts";

const viewport = { width: 1440, height: 900 };
const benchmarks = process.env.NOOPOLIS_BENCHMARKS === "1";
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
  delete project.population; // the pictures are of the sky, and of moonlight on the houses
  const minute = instant.hour * 60 + instant.minute;
  project.liveSession = { ...project.liveSession, speed: 1, startMinute: minute };
  project.liveWeather = { mode: "climate", preset: "temperate", day: weatherDayOffset(instant) };
  return { project, minute, instant };
}

async function readMoonDisc(page: Page): Promise<MoonDisc> {
  return page.evaluate(() => {
    const canvas = Array.from(document.querySelectorAll<HTMLCanvasElement>("canvas")).find((node) => node.dataset["moon"] === "1");
    if (!canvas) return { visible: false, phase: 0, xPct: 0, yPct: 0 };
    return {
      visible: true,
      phase: Number.parseFloat(canvas.dataset["moonPhase"] || "0"),
      xPct: Number.parseFloat(canvas.dataset["moonX"] || "0"),
      yPct: Number.parseFloat(canvas.dataset["moonY"] || "0"),
    };
  });
}

async function openNight(
  page: Page,
  origin: string,
  look: "current" | "detailed" | "pixel",
  phase: MoonPhaseShot,
): Promise<void> {
  const { project, minute } = nightProject(phase);
  const shot = moonShotCamera(phase);
  const camera = { ...shot, cityAnchor: shot.anchor ? [...shot.anchor] : undefined };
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
  await page.evaluate((detail) => {
    window.dispatchEvent(new Event("resize"));
    window.dispatchEvent(new CustomEvent("noopolis:camera-pose", { detail }));
  }, camera);
  await page.locator('.orbit-pane[data-map-tiles-pending="0"]').waitFor({ timeout: READY_TIMEOUT_MS });
  await waitFrames(page, look === "detailed" ? 12 : 6);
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
          detail: {
            cityAnchor: [-275.8, 10, -76.3],
            yaw: -2.4,
            tilt: -0.3,
            captureFov: 82,
            orbitPan: { x: pan * 0.4, y: pan * 0.15 },
          },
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

test("raf pan stays at 60 fps with moonlight on all looks", { skip: !driver || !benchmarks, timeout: 600_000 }, async (t) => {
  const browser = await launchChrome({ args: ["--disable-frame-rate-limit", "--disable-gpu-vsync"] });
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
    assert.ok(r.p95Ms <= 16.7, `${look} p95 ${r.p95Ms.toFixed(2)} ms`);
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
      luminance[phase] = await meanCanvasLuminance(page);
      if (phase === "half" && disc.visible) {
        const shotPng = (await page.locator(".map-stage").screenshot({ type: "png" })).toString("base64");
        const limb = await page.evaluate(async ({ imageBase64, xPct, yPct }) => {
          const blob = await fetch(`data:image/png;base64,${imageBase64}`).then((r) => r.blob());
          const bitmap = await createImageBitmap(blob);
          const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
          const ctx = canvas.getContext("2d");
          if (!ctx) return { lit: 0, dark: 0 };
          ctx.drawImage(bitmap, 0, 0);
          const px = (xPct / 100) * bitmap.width;
          const py = (yPct / 100) * bitmap.height;
          const sum = (dx: number, dy: number) => {
            const p = ctx.getImageData(Math.round(px + dx), Math.round(py + dy), 1, 1).data;
            return p[0]! + p[1]! + p[2]!;
          };
          bitmap.close();
          return { lit: sum(22, 18), dark: sum(-22, -18) };
        }, { imageBase64: shotPng, xPct: disc.xPct, yPct: disc.yPct });
        assert.ok(limb.lit > limb.dark + 30, `half moon lit side is lower right (lit=${limb.lit}, dark=${limb.dark})`);
        (report as { limb?: unknown }).limb = limb;
      }
      if (phase === "full") {
        const shot = moonShotCamera("full");
        await page.evaluate((detail) => {
          window.dispatchEvent(new CustomEvent("noopolis:camera-pose", { detail }));
        }, { ...shot, cityAnchor: shot.anchor ? [...shot.anchor] : undefined, yaw: shot.yaw! + 1.3 });
        await waitFrames(page, 8);
        const turned = await readMoonDisc(page);
        assert.equal(turned.visible, false, "turning off the moon azimuth takes the disc out of frame");
        await page.evaluate((detail) => {
          window.dispatchEvent(new CustomEvent("noopolis:camera-pose", { detail }));
        }, { ...shot, cityAnchor: shot.anchor ? [...shot.anchor] : undefined });
        await waitFrames(page, 12);
      }
      const shotReport = {
        label: instant.label,
        meanLuminance: Number(luminance[phase].toFixed(4)),
        moonDisc: disc.visible
          ? { phase: Number(disc.phase.toFixed(3)), xPct: Number(disc.xPct.toFixed(1)), yPct: Number(disc.yPct.toFixed(1)) }
          : null,
      };
      (report.shots as Record<string, unknown>)[phase] = shotReport;
      if (phase === "new") {
        assert.equal(disc.visible, false, "new moon night hides the disc");
      } else {
        assert.ok(disc.visible, `${phase} moon night shows the disc in frame`);
        assert.ok(disc.yPct > 8 && disc.yPct < 55, `moon disc sits in the sky (${disc.yPct.toFixed(1)}% from top)`);
      }
      if (phase === "full") assert.ok(disc.phase > 0.97, "full moon disc is nearly fully lit");
      if (phase === "half") {
        assert.ok(disc.phase > 0.48 && disc.phase < 0.62, `first quarter disc is about half lit (${disc.phase.toFixed(2)})`);
      }
      await page.screenshot({ path: file, fullPage: false });
    } finally {
      await page.context().close();
    }
  }
  assert.ok(luminance.full > luminance.new * 1.12,
    `full moon lights the city more than new moon (full=${luminance.full.toFixed(4)}, new=${luminance.new.toFixed(4)})`);
  await writeFile(path.join(outDir, "moonlight-report.json"), `${JSON.stringify(report, null, 2)}\n`);
});