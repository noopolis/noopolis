// A headless video of a lockdown rumor run (rumor-batch.ts writes replay.json): the Almagro scene on Palacio Raggio
// with the rumor cutaway over it. Frame-stepped: each video frame seeks the cutaway to an exact tick, steps the paused
// 3D session until its clock reaches the same minute and paints that minute's light, then takes the screenshot. So one
// recording shows the cutaway and the street at one time, and its timing never depends on how fast the machine draws.
// `--measure` instead lets the page play for 5 seconds and reports its frame gaps (60 fps is a 16.7 ms median). Both
// start at 07:00 on 25 March 2020. Run against a dev server:
//   node --conditions=noopolis-source scripts/rumor-shots.ts --origin=http://localhost:56891/ --replay=<replay.json>
//   --out=<dir> [--seconds=5] [--fps=30] [--from=0] [--to=72] [--measure] [--anchor=x,y,z] [--zoom=] [--tilt=] [--yaw=]
import { execFile } from "node:child_process";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import type { Page } from "playwright-core";
import { RUMOR_START_MINUTE, RUMOR_TICK_MINUTES, type Society } from "@noopolis/model";
import { registryDocument } from "../src/simulation/catalog/index.ts";
import { openWorldForCapture, type CaptureCamera } from "./capture-helpers.ts";
import { launchChrome } from "./chrome-driver.ts";
import { captureSimulationStep } from "./landing-capture-page.ts";

const run = promisify(execFile);
const arg = (name: string, fallback: string): string =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? (process.argv.includes(`--${name}`) ? "1" : fallback);
const point = (text: string): [number, number, number] => { const [x = 0, y = 0, z = 0] = text.split(",").map(Number); return [x, y, z]; };
// Over Rivadavia at Palacio Raggio's cupola (its wedge tip), high enough that the cutaway leaves the building in view.
const CAMERA: CaptureCamera = { anchor: point(arg("anchor", "-276,0,314")), zoom: Number(arg("zoom", ".7")),
  tilt: Number(arg("tilt", ".45")), yaw: Number(arg("yaw", "-1.4")) };
const SEEK = "noopolis:rumor-seek";

const frameGaps = (page: Page, ms: number): Promise<{ frames: number; median: number; p95: number; max: number }> => page.evaluate((span) =>
  new Promise((resolve) => {
    const gaps: number[] = [];
    let last = performance.now();
    const end = last + span;
    const tick = (now: number): void => {
      gaps.push(now - last);
      last = now;
      if (now < end) { requestAnimationFrame(tick); return; }
      const sorted = [...gaps].sort((a, b) => a - b), at = (q: number): number => Math.round((sorted[Math.floor(q * (sorted.length - 1))] ?? 0) * 10) / 10;
      resolve({ frames: gaps.length, median: at(0.5), p95: at(0.95), max: at(1) });
    };
    requestAnimationFrame(tick);
  }), ms);

// The session's minutes since midnight of its first day, from the dock clock, unwrapped past each midnight.
function sessionClock(page: Page): () => Promise<number> {
  let last = -1, days = 0;
  return async () => {
    const text = await page.locator(".live-dock .live-time").textContent() ?? "", match = /(\d{2}):(\d{2})/u.exec(text);
    if (!match) throw new Error(`No session clock in "${text}".`);
    const minute = Number(match[1]) * 60 + Number(match[2]);
    if (minute < last - 720) days++;
    last = minute;
    return days * 1440 + minute;
  };
}

const nextFrames = (page: Page): Promise<void> => page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));

async function main(): Promise<void> {
  const origin = arg("origin", "http://localhost:56891/"), replayFile = path.resolve(arg("replay", "")), out = path.resolve(arg("out", "rumor-shots"));
  const seconds = Number(arg("seconds", "5")), fps = Number(arg("fps", "30")), from = Number(arg("from", "0")), to = Number(arg("to", "72"));
  const measure = arg("measure", "") === "1";
  await mkdir(out, { recursive: true });
  const body = await readFile(replayFile);
  const browser = await launchChrome();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    page.on("pageerror", (e) => console.error(e.message));
    await page.route("**/__rumor/replay.json", (route) => route.fulfill({ body, contentType: "application/json" }));
    const scene = registryDocument("society/scene-covid-couple") as Society;
    const project: Society = { ...scene, liveWeather: { mode: "scripted", pattern: ["sun"], interval: 60, chance: 0 } };
    const params: Record<string, string> = { rumor: "/__rumor/replay.json", rumorFrom: String(from) };
    if (!measure) params["rumorPaused"] = "1";
    await openWorldForCapture(page, origin, project, { camera: CAMERA, readyTimeoutMs: 240_000, params,
      ...(measure ? { settleTicks: 1 } : { capture: "landing", waitLiveTick: true }) });
    await page.evaluate((detail) => window.dispatchEvent(new CustomEvent("noopolis:camera-pose", { detail })),
      { cityAnchor: CAMERA.anchor, zoom: CAMERA.zoom, tilt: CAMERA.tilt, yaw: CAMERA.yaw, orbitPan: { x: 0, y: 0 } });
    await page.locator('.rumor-overlay[data-rumor-ready="true"]').waitFor({ timeout: 60_000 });
    if (measure) {
      const gaps = await frameGaps(page, 5000);
      await writeFile(path.join(out, "frame-gaps.json"), JSON.stringify(gaps, null, 2) + "\n");
      console.log(JSON.stringify(gaps));
      return;
    }
    const dir = path.join(out, "frames"), count = Math.round(seconds * fps);
    await rm(dir, { recursive: true, force: true });
    await mkdir(dir, { recursive: true });
    const clock = sessionClock(page);
    let steps = 0;
    for (let n = 0; n < count; n++) {
      const tick = from + ((to - from) * n) / Math.max(1, count - 1), minute = RUMOR_START_MINUTE + tick * RUMOR_TICK_MINUTES;
      while (await clock() < Math.floor(minute)) { await captureSimulationStep(page); steps++; }
      await page.evaluate((detail) => window.dispatchEvent(new CustomEvent("noopolis:capture-frame", { detail })), { fraction: 1, minute });
      await page.evaluate(({ name, detail }) => document.dispatchEvent(new CustomEvent(name, { detail })), { name: SEEK, detail: tick });
      await nextFrames(page);
      await page.screenshot({ path: path.join(dir, `${String(n).padStart(5, "0")}.jpg`), quality: 88 });
    }
    const file = path.join(out, "rumor-clip.mp4");
    try {
      await run("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(fps), "-i", path.join(dir, "%05d.jpg"),
        "-c:v", "libx264", "-pix_fmt", "yuv420p", file]);
      console.log(`wrote ${file} (${count} frames, ticks ${from} to ${to}, ${steps} session steps)`);
    } catch {
      // A machine without ffmpeg hands back the frames; encode them where it is installed.
      console.log(`wrote ${count} frames to ${dir} (${steps} session steps), not encoded: ffmpeg did not run here`);
    }
  } finally {
    await browser.close();
  }
}

await main();
