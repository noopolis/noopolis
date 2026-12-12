// Headless frame strips of the Almagro scene's 21:00 applause (society/scene-covid-couple, 25 March 2020): from the street,
// from above and close on Mara and Julián's window, one frame a minute from 20:58 to 21:05 and the frame times while it
// runs. The session plays at `--speed` so the minutes pass in seconds. Run against a dev server:
//   node --conditions=noopolis-source scripts/applause-shots.ts --origin=http://localhost:56710/ --out=<dir>
//   [--views=street,above,close] [--speed=20] [--from=20:58] [--to=21:05] [--measure=21:01] (camera flags: see VIEWS)
import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import type { Browser, Page } from "playwright-core";
import { clockMinute, clockTime, type Society } from "@noopolis/model";
import { registryDocument } from "../src/simulation/catalog/index.ts";
import { openWorldForCapture, type CaptureCamera } from "./capture-helpers.ts";
import { launchChrome } from "./chrome-driver.ts";
import { painted } from "./time-driver.ts";

const run = promisify(execFile);
const arg = (name: string, fallback: string): string =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;

// The flat's building on the map, and each view's camera (yaw = atan2(out x, out z) faces a front head on).
const HOME: [number, number, number] = [-269.26, 2.5, 291.2];
const point = (text: string): [number, number, number] => { const [x = 0, y = 0, z = 0] = text.split(",").map(Number); return [x, y, z]; };
const VIEWS: Record<string, CaptureCamera> = {
  // From the street up at the balconied block across Rivadavia, where most neighbours come out.
  street: { anchor: point(arg("anchor", "-253.7,6,309.1")), zoom: Number(arg("streetZoom", "2.6")), tilt: Number(arg("streetTilt", ".3")),
    yaw: Number(arg("streetYaw", ".22")) },
  above: { anchor: HOME, zoom: Number(arg("aboveZoom", ".7")), tilt: Number(arg("aboveTilt", ".62")), yaw: Number(arg("yaw", "3.6")) },
  // Mara and Julián's window, from across the avenue.
  close: { anchor: point(arg("closeAnchor", "-267.5,5,292.3")), zoom: Number(arg("closeZoom", "3.5")), tilt: Number(arg("closeTilt", ".25")),
    yaw: Number(arg("yaw", "3.6")) },
};

const shown = (page: Page): Promise<number> => page.evaluate(() => {
  const match = /(\d{2}):(\d{2})/u.exec(document.querySelector(".live-dock .live-time")?.textContent ?? "");
  return match ? Number(match[1]) * 60 + Number(match[2]) : -1;
});

// Frame gaps over `ms` of the page's own animation frames.
const frameGaps = (page: Page, ms: number): Promise<{ frames: number; median: number; p95: number; max: number }> => page.evaluate((span) =>
  new Promise((done) => {
    const gaps: number[] = [];
    let last = 0;
    const end = performance.now() + span;
    const tick = (time: number): void => {
      if (last) gaps.push(time - last);
      last = time;
      if (time < end) { requestAnimationFrame(tick); return; }
      const sorted = gaps.sort((a, b) => a - b), at = (q: number): number => Math.round((sorted[Math.floor(q * (sorted.length - 1))] ?? 0) * 10) / 10;
      done({ frames: gaps.length, median: at(.5), p95: at(.95), max: at(1) });
    };
    requestAnimationFrame(tick);
  }), ms);

async function strip(browser: Browser, origin: string, view: string, out: string): Promise<Record<string, unknown>> {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  page.on("pageerror", (e) => console.error(`[${view}] ${e.message}`));
  const from = clockMinute(arg("from", "20:58")), to = clockMinute(arg("to", "21:05")), measureAt = clockMinute(arg("measure", "21:01"));
  try {
    const scene = registryDocument("society/scene-covid-couple") as Society;
    const project: Society = { ...scene, liveSession: { ...scene.liveSession, speed: Number(arg("speed", "20")) },
      liveWeather: { mode: "scripted", pattern: ["sun"], interval: 60, chance: 0 } };
    await openWorldForCapture(page, origin, project, { targetTime: clockTime(from - 4), settleTicks: 1, waitRenderFrames: 30,
      camera: VIEWS[view]!, readyTimeoutMs: 240_000 });
    const camera = VIEWS[view]!;
    if (camera.anchor) {
      await page.evaluate((detail) => window.dispatchEvent(new CustomEvent("noopolis:camera-pose", { detail })),
        { cityAnchor: camera.anchor, zoom: camera.zoom, tilt: camera.tilt, yaw: camera.yaw, orbitPan: { x: 0, y: 0 } });
      await painted(page);
    }
    await painted(page);
    const frames: string[] = [];
    let timing: Record<string, number> | undefined;
    for (let minute = from; minute <= to; minute++) {
      await page.waitForFunction((m) => {
        const match = /(\d{2}):(\d{2})/u.exec(document.querySelector(".live-dock .live-time")?.textContent ?? "");
        return !!match && Number(match[1]) * 60 + Number(match[2]) >= m;
      }, minute, { timeout: 180_000, polling: 50 });
      const file = path.join(out, `${view}-${clockTime(minute).replace(":", "")}.png`);
      await page.screenshot({ path: file });
      frames.push(`${clockTime(await shown(page))}`);
      if (minute === measureAt) timing = await frameGaps(page, 2500);
    }
    const tiled = path.join(out, `${view}-strip.png`), count = to - from + 1;
    await run("ffmpeg", ["-y", "-loglevel", "error", "-pattern_type", "glob", "-i", path.join(out, `${view}-[0-9]*.png`),
      "-vf", `scale=480:-1,tile=4x${Math.ceil(count / 4)}`, tiled]);
    return { view, strip: tiled, frames, ...(timing && { frameGapsAt2101: timing }) };
  } finally {
    await page.close();
  }
}

const origin = arg("origin", "http://localhost:56710/"), out = path.resolve(arg("out", "applause-shots"));
await mkdir(out, { recursive: true });
const browser = await launchChrome();
const results: Record<string, unknown>[] = [];
try {
  for (const view of arg("views", "street,above,close").split(",")) {
    const result = await strip(browser, origin, view, out);
    console.log(JSON.stringify(result));
    results.push(result);
  }
} finally {
  await browser.close();
}
await writeFile(path.join(out, "frames.json"), JSON.stringify(results, null, 2));
