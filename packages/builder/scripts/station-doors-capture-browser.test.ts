// Headless daytime stills: Centraal platform boarding and Kalverstraat shop doors (artifact paths via NOOPOLIS_LIVE_ARTIFACTS).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdir, stat } from "node:fs/promises";
import path from "node:path";
import { PNG } from "pngjs";
import { test } from "vitest";
import type { Page } from "playwright-core";
import { amsterdamSociety } from "../src/simulation/catalog/amsterdam-society.ts";
import { CAPTURE_CSS, jumpToClockTime, openWorldForCapture, paintCaptureLighting, waitFrames } from "./capture-helpers.ts";
import type { Society } from "@noopolis/model";
import { driver, launchChrome } from "./chrome-driver.ts";
import { serveDist } from "./static-site-driver.ts";

const viewport = { width: 1440, height: 900 };
const outDir = process.env.NOOPOLIS_LIVE_ARTIFACTS ?? "/tmp/noopolis-station-doors";

const centraal = {
  anchor: [226.1, 0.33, -283.2] as const,
  yaw: 1.22,
  tilt: 0.55,
  zoom: 17.8,
};

const kalverstraat = {
  anchor: [-36.0, 0.33, 63.74] as const,
  yaw: -0.55,
  tilt: 0.48,
  zoom: 23.5,
};

function nonBackgroundPixels(png: PNG, x0: number, y0: number, x1: number, y1: number): number {
  let count = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const p = (y * png.width + x) * 4;
    const r = png.data[p]!, g = png.data[p + 1]!, b = png.data[p + 2]!;
    if (r + g + b > 40 && (Math.max(r, g, b) - Math.min(r, g, b) > 8 || r + g + b > 120)) count++;
  }
  return count;
}

async function ensureLive(page: Page): Promise<void> {
  const play = page.getByRole("button", { name: "Play live simulation" });
  if (await play.count()) await play.click();
  await page.locator('.live-dock[aria-busy="false"]').waitFor({ timeout: 120_000 });
}

async function captureStill(page: Page, origin: string, project: Society, id: string, camera: typeof centraal, minute: number): Promise<string> {
  await openWorldForCapture(page, origin, project, {
    camera: { anchor: [...camera.anchor], yaw: camera.yaw, tilt: camera.tilt, zoom: camera.zoom },
    targetTime: "08:15",
    settleTicks: 0,
    waitRenderFrames: 40,
    look: "day",
    capture: "still",
    readyTimeoutMs: 120_000,
  });
  await ensureLive(page);
  await page.waitForFunction(
    () => {
      const text = document.querySelector(".live-time")?.textContent ?? "";
      const match = /(\d{2}):(\d{2})/.exec(text);
      if (!match) return false;
      const mins = Number(match[1]) * 60 + Number(match[2]);
      return mins >= 8 * 60 + 10 && mins <= 8 * 60 + 20;
    },
    { timeout: 120_000, polling: 200 },
  );
  await paintCaptureLighting(page, minute);
  await waitFrames(page, 20);
  const file = path.join(outDir, `${id}.png`);
  await page.screenshot({ path: file, fullPage: false });
  const info = await stat(file);
  assert.ok(info.size > 50_000, `${id} png should be a full render`);
  const png = PNG.sync.read(readFileSync(file));
  assert.equal(png.width, viewport.width);
  const signal = nonBackgroundPixels(png, 200, 200, png.width - 200, png.height - 120);
  assert.ok(signal > 25_000, `${id} should show a detailed street scene (${signal} lit pixels)`);
  return file;
}

test("station and door daytime captures", {
  skip: !driver,
  timeout: 300_000,
}, async (t) => {
  await mkdir(outDir, { recursive: true });
  const site = await serveDist();
  t.onTestFinished(() => site.close());
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport, reducedMotion: "reduce" });
  await page.addStyleTag({ content: CAPTURE_CSS });
  const origin = site.origin + "/";
  const project = structuredClone(amsterdamSociety());
  project.liveSession = { ...project.liveSession, startMinute: 7 * 60 + 45, weather: false, speed: 12 };
  const centraalPath = await captureStill(page, origin, project, "centraal-platform-0815", centraal, 8 * 60 + 15);
  const kalverPath = await captureStill(page, origin, structuredClone(project), "kalverstraat-doors-0815", kalverstraat, 8 * 60 + 15);
  assert.ok(centraalPath.endsWith(".png") && kalverPath.endsWith(".png"));
});