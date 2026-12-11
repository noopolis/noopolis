// Headless close-ups of Mara and Julián in their Almagro flat (society/scene-covid-couple) at a few times of day,
// frame strips through what they do there, and the frame times of the close-up. Run against a dev server:
//   node --conditions=noopolis-source scripts/couple-shots.ts --origin=http://localhost:56700/ --out=<dir>
//   [--times=07:10,10:30,19:10,21:00,23:30] [--frames=8] [--span=20] [--measure=10] [--zoom=1.6] [--tilt=.5] [--yaw=]
//   [--anchor=x,y,z] (the world point to look at) [--pan=x,y] (an orbit pan to another room) [--tag=] (added to the file names) [--crop=w:h:x:y]
import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import type { Browser, Page } from "playwright-core";
import type { Society } from "@noopolis/model";
import { registryDocument } from "../src/simulation/catalog/index.ts";
import { openWorldForCapture } from "./capture-helpers.ts";
import { launchChrome } from "./chrome-driver.ts";
import { painted } from "./time-driver.ts";

const run = promisify(execFile);
const arg = (name: string, fallback: string): string =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;

const anchorArg = (): [number, number, number] => {
  const [x = 0, y = 0, z = 0] = arg("anchor", "").split(",").map(Number);
  return [x, y, z];
};

// Frame gaps and the main-thread work inside each animation frame, recorded from the page's own clock.
const arm = (): void => {
  const gaps: number[] = [], work: number[] = [];
  let open = false, last = 0;
  const native = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (callback: FrameRequestCallback) => native((time) => {
    const start = performance.now();
    callback(time);
    if (!open) return;
    if (last && time !== last) gaps.push(time - last);
    if (time !== last) work.push(performance.now() - start);
    else work[work.length - 1] = (work[work.length - 1] ?? 0) + performance.now() - start;
    last = time;
  });
  Object.assign(window, {
    __frameBegin: () => { open = true; gaps.length = 0; work.length = 0; last = 0; },
    __frameEnd: () => { open = false; return { gaps: [...gaps], work: [...work] }; },
  });
};

const pct = (list: readonly number[], q: number): number => {
  const sorted = [...list].sort((a, b) => a - b);
  return Math.round((sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0) * 100) / 100;
};

async function measure(page: Page, seconds: number): Promise<Record<string, number>> {
  await page.evaluate(() => (window as unknown as { __frameBegin(): void }).__frameBegin());
  const until = await page.evaluate((ms) => performance.now() + ms, seconds * 1000);
  await page.waitForFunction((at) => performance.now() >= at, until, { polling: 100, timeout: seconds * 1000 + 30_000 });
  const { gaps, work } = await page.evaluate(() => (window as unknown as { __frameEnd(): { gaps: number[]; work: number[] } }).__frameEnd());
  return { frames: gaps.length, gapMedian: pct(gaps, .5), gapP95: pct(gaps, .95), gapMax: pct(gaps, 1), workMedian: pct(work, .5),
    workP95: pct(work, .95), workMean: Math.round(work.reduce((s, w) => s + w, 0) / Math.max(1, work.length) * 100) / 100 };
}

async function shoot(browser: Browser, origin: string, time: string, out: string): Promise<Record<string, unknown>> {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  page.on("pageerror", (e) => console.error(`[${time}] ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") console.error(`[${time}] ${m.text().slice(0, 300)}`); });
  await page.addInitScript(arm);
  const name = time.replace(":", "") + arg("tag", "");
  try {
    const scene = registryDocument("society/scene-covid-couple") as Society;
    const project: Society = { ...scene, liveWeather: { mode: "scripted", pattern: ["sun"], interval: 60, chance: 0 } };
    const started = Date.now();
    await openWorldForCapture(page, origin, project, { targetTime: time, settleTicks: 2, waitRenderFrames: 40,
      camera: { floor: { place: "home-mara-julian", index: 3 }, zoom: Number(arg("zoom", "1.6")), tilt: Number(arg("tilt", ".5")),
        ...(arg("yaw", "") && { yaw: Number(arg("yaw", "0")) }),
        ...(arg("pan", "") && { orbitPan: { x: Number(arg("pan", "0,0").split(",")[0]), y: Number(arg("pan", "0,0").split(",")[1]) } }) }, readyTimeoutMs: 180_000 });
    if (arg("anchor", "")) {
      await page.evaluate((detail) => window.dispatchEvent(new CustomEvent("noopolis:camera-pose", { detail })),
        { cityAnchor: anchorArg(), zoom: Number(arg("zoom", "1.6")), tilt: Number(arg("tilt", ".5")), ...(arg("yaw", "") && { yaw: Number(arg("yaw", "0")) }), orbitPan: { x: 0, y: 0 } });
      await painted(page);
    }
    await painted(page);
    const loadMs = Date.now() - started;
    const close = path.join(out, `${name}-close.png`);
    await page.screenshot({ path: close });
    const timing = await measure(page, Number(arg("measure", "10")));
    const frames = Number(arg("frames", "8")), every = Number(arg("span", "20")) / frames * 1000;
    for (let i = 0; i < frames; i++) {
      const until = await page.evaluate((ms) => performance.now() + ms, every);
      await page.waitForFunction((at) => performance.now() >= at, until, { polling: 16, timeout: every + 30_000 });
      await page.screenshot({ path: path.join(out, `${name}-f${String(i).padStart(2, "0")}.png`) });
    }
    const strip = path.join(out, `${name}-strip.png`);
    await run("ffmpeg", ["-y", "-loglevel", "error", "-i", path.join(out, `${name}-f%02d.png`),
      "-vf", `crop=${arg("crop", "800:600:240:200")},scale=320:-1,tile=${frames}x1`, strip]);
    return { time, close, strip, loadMs, ...timing };
  } finally {
    await page.close();
  }
}

async function main(): Promise<void> {
  const origin = arg("origin", "http://localhost:56700/"), out = path.resolve(arg("out", "couple-shots"));
  await mkdir(out, { recursive: true });
  const browser = await launchChrome();
  const results: Record<string, unknown>[] = [];
  try {
    for (const time of arg("times", "07:10,10:30,19:10,21:00,23:30").split(",")) {
      const result = await shoot(browser, origin, time, out);
      console.log(JSON.stringify(result));
      results.push(result);
    }
  } finally {
    await browser.close();
  }
  await writeFile(path.join(out, "frames.json"), JSON.stringify(results, null, 2));
}

await main();
