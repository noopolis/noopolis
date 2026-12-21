// Headless frame strips of the Almagro scene's 21:00 applause (society/scene-covid-couple, 25 March 2020): from the street,
// from the side, from above and close on Mara and Julián's window, one frame a minute, with the frame times at one
// minute (`--uncapped` lifts the 60 fps cap so they show the real cost). `--video` records the build-up instead: frames
// as fast as the page gives them from `--from` to `--to`, played back at the rate they were taken. The session plays at
// `--speed` so the minutes pass in seconds. Run against a dev server:
//   node --conditions=noopolis-source scripts/applause-shots.ts --origin=http://localhost:56720/ --out=<dir>
//   [--views=street,side,above,close] [--speed=20] [--from=20:58] [--to=21:06] [--measure=21:02] [--uncapped] [--video]
// Camera flags: see VIEWS.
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
  process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? (process.argv.includes(`--${name}`) ? "1" : fallback);
const point = (text: string): [number, number, number] => { const [x = 0, y = 0, z = 0] = text.split(",").map(Number); return [x, y, z]; };
const camera = (view: string, anchor: string, zoom: string, tilt: string, yaw: string): CaptureCamera =>
  ({ anchor: point(arg(view + "Anchor", anchor)), zoom: Number(arg(view + "Zoom", zoom)), tilt: Number(arg(view + "Tilt", tilt)), yaw: Number(arg(view + "Yaw", yaw)) });

// Each view's camera; yaw = atan2(out x, out z) faces a wall whose outward normal is `out` head on.
const VIEWS: Record<string, CaptureCamera> = {
  // From the street up at Palacio Raggio's broad east end, its French windows head on.
  street: camera("street", "-273.3,6.2,313", "2.4", ".28", "2.04"),
  // Along Raggio's balconied side, from its broad end.
  side: camera("side", "-276,8,313.8", "2.8", ".25", "-1.5"),
  // Over the palace and its dome.
  above: camera("above", "-276,4,316", "1.4", ".5", "-2.68"),
  // Mara and Julián at their kitchen window on the third floor, from outside it, over the opened flat.
  close: camera("close", "-273.3,5.3,313", "4", ".35", "2.04"),
};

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

const shown = (page: Page): Promise<number> => page.evaluate(() => {
  const match = /(\d{2}):(\d{2})/u.exec(document.querySelector(".live-dock .live-time")?.textContent ?? "");
  return match ? Number(match[1]) * 60 + Number(match[2]) : -1;
});
const reach = (page: Page, minute: number): Promise<unknown> => page.waitForFunction((m) => {
  const match = /(\d{2}):(\d{2})/u.exec(document.querySelector(".live-dock .live-time")?.textContent ?? "");
  return !!match && Number(match[1]) * 60 + Number(match[2]) >= m;
}, minute, { timeout: 180_000, polling: 50 });

async function open(browser: Browser, origin: string, view: string, from: number): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  page.on("pageerror", (e) => console.error(`[${view}] ${e.message}`));
  const scene = registryDocument("society/scene-covid-couple") as Society, cam = VIEWS[view]!;
  const project: Society = { ...scene, liveSession: { ...scene.liveSession, speed: Number(arg("speed", "20")) },
    liveWeather: { mode: "scripted", pattern: ["sun"], interval: 60, chance: 0 } };
  await openWorldForCapture(page, origin, project, { targetTime: clockTime(from - 4), settleTicks: 1, waitRenderFrames: 30, camera: cam, readyTimeoutMs: 240_000 });
  await page.evaluate((detail) => window.dispatchEvent(new CustomEvent("noopolis:camera-pose", { detail })),
    { cityAnchor: cam.anchor, zoom: cam.zoom, tilt: cam.tilt, yaw: cam.yaw, orbitPan: { x: 0, y: 0 } });
  await painted(page);
  return page;
}

async function strip(browser: Browser, origin: string, view: string, out: string): Promise<Record<string, unknown>> {
  const from = clockMinute(arg("from", "20:58")), to = clockMinute(arg("to", "21:06")), measureAt = clockMinute(arg("measure", "21:02"));
  const page = await open(browser, origin, view, from);
  try {
    const frames: string[] = [];
    let timing: Record<string, number> | undefined;
    for (let minute = from; minute <= to; minute++) {
      await reach(page, minute);
      await page.screenshot({ path: path.join(out, `${view}-${clockTime(minute).replace(":", "")}.png`) });
      frames.push(clockTime(await shown(page)));
      if (minute === measureAt) timing = await frameGaps(page, 2500);
    }
    const tiled = path.join(out, `${view}-strip.png`), count = to - from + 1;
    // Tiled where ffmpeg is installed; the frames stand on their own where it is not.
    const tiledOk = await run("ffmpeg", ["-y", "-loglevel", "error", "-pattern_type", "glob", "-i", path.join(out, `${view}-[0-9]*.png`),
      "-vf", `scale=480:-1,tile=4x${Math.ceil(count / 4)}`, tiled]).then(() => true, () => false);
    return { view, ...(tiledOk && { strip: tiled }), frames, ...(timing && { frameGaps: timing }) };
  } finally {
    await page.close();
  }
}

async function video(browser: Browser, origin: string, view: string, out: string): Promise<Record<string, unknown>> {
  const from = clockMinute(arg("from", "20:59")), to = clockMinute(arg("to", "21:02"));
  const page = await open(browser, origin, view, from), dir = path.join(out, `${view}-video`);
  await mkdir(dir, { recursive: true });
  try {
    await reach(page, from);
    const started = performance.now();
    let n = 0;
    while (await shown(page) < to) await page.screenshot({ path: path.join(dir, `${String(n++).padStart(5, "0")}.jpg`), quality: 85 });
    const fps = n / ((performance.now() - started) / 1000), file = path.join(out, `${view}-buildup.mp4`);
    const encoded = await run("ffmpeg", ["-y", "-loglevel", "error", "-framerate", fps.toFixed(2), "-i", path.join(dir, "%05d.jpg"),
      "-c:v", "libx264", "-pix_fmt", "yuv420p", "-vf", "scale=960:-2", file]).then(() => true, () => false);
    return { view, ...(encoded ? { video: file } : { dir }), frames: n, fps: Math.round(fps * 10) / 10 };
  } finally {
    await page.close();
  }
}

const origin = arg("origin", "http://localhost:56720/"), out = path.resolve(arg("out", "applause-shots"));
await mkdir(out, { recursive: true });
const browser = await launchChrome(arg("uncapped", "") ? { args: ["--disable-gpu-vsync", "--disable-frame-rate-limit"] } : {});
const results: Record<string, unknown>[] = [];
try {
  for (const view of arg("views", arg("video", "") ? "street" : "street,side,above,close").split(",")) {
    const result = await (arg("video", "") ? video : strip)(browser, origin, view, out);
    console.log(JSON.stringify(result));
    results.push(result);
  }
} finally {
  await browser.close();
}
await writeFile(path.join(out, arg("video", "") ? "video.json" : "frames.json"), JSON.stringify(results, null, 2));
