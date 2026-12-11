// Measures and shoots the open interiors the interior kit furnishes, the same way on any branch.
// Usage (from packages/builder, against a running dev server or `dist`):
//   node --conditions=noopolis-source scripts/interior-kit-probe.ts frames <origin|dist> <out.json>
//   node --conditions=noopolis-source scripts/interior-kit-probe.ts shots <origin|dist> <out-dir> [scene,...]
//   node --conditions=noopolis-source scripts/interior-kit-probe.ts look <origin|dist> <out-stem> <scene> x,y,notches[,yaw] ...
//   node --conditions=noopolis-source scripts/interior-kit-probe.ts strip <origin|dist> <out-stem> <scene> hh:mm x,y,notches[,yaw] count everyMs
// `frames` opens each scene's interior and reports frame gaps, the main-thread work in each animation frame and, where
// the GPU offers timer queries, GPU time per frame, over PROBE_MS (6 s) at rest and while the camera turns; plus the
// open time and the bytes the page loaded. `shots` writes the cutaway and close views of each scene's floor.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Page } from "playwright-core";
import { registryDocument } from "../src/simulation/catalog/index.ts";
import { arm } from "./amsterdam-look-probe.ts";
import { openWorldForCapture, waitFrames, type CaptureCamera } from "./capture-helpers.ts";
import { launchChrome } from "./chrome-driver.ts";
import { serveDist } from "./static-site-driver.ts";

interface Scene { ref: string; time: string; camera: CaptureCamera & { floor: { place: string; index: number } } }
export const scenes: Readonly<Record<string, Scene>> = {
  couple: { ref: "society/scene-covid-couple", time: "08:40", camera: { floor: { place: "home-mara-julian", index: 3 }, zoom: 1.6, tilt: .5 } },
  cafe: { ref: "society/scene-brewed-awakening", time: "10:00", camera: { floor: { place: "brewed-awakening", index: 2 }, zoom: 2.3, tilt: .62 } },
  newsroom: { ref: "society/scene-clank-and-slop", time: "10:00",
    camera: { floor: { place: "clank-and-slop", index: 1 }, anchor: [-13, 2.4, 385], zoom: 2.1, tilt: .55 } },
  amsterdam: { ref: "society/amsterdam", time: "07:10", camera: { floor: { place: "home-visser", index: 0 }, zoom: 1.6, tilt: .5 } },
};
const PROBE_MS = Number(process.env["PROBE_MS"] ?? 6000);

const pct = (values: number[], p: number): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return Math.round((sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1))] ?? 0) * 100) / 100;
};
type Sample = { gaps: number[]; work: number[]; gpu: number[]; timer: boolean };
const summary = (s: Sample) => ({
  frames: s.gaps.length, gapMedian: pct(s.gaps, .5), gapP95: pct(s.gaps, .95), gapMax: pct(s.gaps, 1),
  workMedian: pct(s.work, .5), workP95: pct(s.work, .95), gpuMedian: pct(s.gpu, .5), gpuP95: pct(s.gpu, .95), timer: s.timer,
});

async function open(page: Page, origin: string, scene: Scene, given: CaptureCamera = scene.camera): Promise<number> {
  const started = Date.now(), floor = process.env["PROBE_FLOOR"];
  // PROBE_FLOOR opens another floor of the scene's place.
  const camera = floor && given.floor ? { ...given, floor: { ...given.floor, index: Number(floor) } } : given;
  await openWorldForCapture(page, origin, registryDocument(scene.ref), { camera, targetTime: scene.time, settleTicks: 1,
    waitRenderFrames: 60, readyTimeoutMs: 240_000 });
  await page.waitForFunction(() => document.querySelector<HTMLElement>(".orbit-pane")?.dataset["cutaway"], undefined, { timeout: 60_000 });
  // A scene that follows its people frames them on load: set the pose again once it is in, which stops the follow.
  await page.evaluate((c) => window.dispatchEvent(new CustomEvent("noopolis:camera-pose", { detail: {
    ...(c.anchor && { cityAnchor: c.anchor }), yaw: c.yaw ?? .6, tilt: c.tilt, zoom: c.zoom } })), camera);
  await waitFrames(page, 45);
  return Date.now() - started;
}

const measure = async (page: Page, run: () => Promise<unknown>): Promise<ReturnType<typeof summary>> => {
  await page.evaluate(() => (window as unknown as { __probeBegin(): void }).__probeBegin());
  await run();
  return summary(await page.evaluate(() => (window as unknown as { __probeEnd(): Sample }).__probeEnd()));
};

// Turns the camera a quarter round the open floor over `ms`, as a person looking round the room does.
const turn = (page: Page, ms: number, camera: CaptureCamera): Promise<void> => page.evaluate(({ ms, camera }) => new Promise<void>((done) => {
  const start = performance.now(), yaw = camera.yaw ?? .6;
  const step = (): void => {
    const t = Math.min(1, (performance.now() - start) / ms);
    window.dispatchEvent(new CustomEvent("noopolis:camera-pose", { detail: { yaw: yaw + t * Math.PI / 2, tilt: camera.tilt, zoom: camera.zoom } }));
    if (t < 1) requestAnimationFrame(step); else done();
  };
  requestAnimationFrame(step);
}), { ms, camera });

async function frames(origin: string, out: string): Promise<void> {
  const browser = await launchChrome();
  const result: Record<string, unknown> = {};
  try {
    for (const [name, scene] of Object.entries(scenes)) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
      let bytes = 0;
      page.on("response", (r) => { void r.body().then((b) => { bytes += b.length; }, () => {}); });
      await page.addInitScript(arm);
      const openMs = await open(page, origin, scene);
      const play = page.getByRole("button", { name: "Play live simulation" });
      if (await play.count()) await play.click();
      const rest = await measure(page, () => page.evaluate((ms) => new Promise((done) => setTimeout(done, ms)), PROBE_MS));
      const turning = await measure(page, () => turn(page, PROBE_MS, scene.camera));
      result[name] = { openMs, bytes, rest, turning };
      console.log(name, JSON.stringify(result[name]));
      await page.close();
    }
  } finally { await browser.close(); }
  await writeFile(out, JSON.stringify(result, null, 2));
}

// The cutaway from above and two closer views inside, turned to face different walls.
const VIEWS: readonly [string, number, number, number][] = [["cutaway", .8, .62, .6], ["close-a", 3, .42, .6], ["close-b", 3, .42, 2.4]];

async function shots(origin: string, out: string, only: string[]): Promise<void> {
  await mkdir(out, { recursive: true });
  const browser = await launchChrome();
  try {
    for (const [name, scene] of Object.entries(scenes)) {
      if (only.length && !only.includes(name)) continue;
      for (const [view, zoom, tilt, yaw] of VIEWS) {
        const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
        await open(page, origin, scene, { ...scene.camera, zoom: (scene.camera.zoom ?? 1) * zoom, tilt, yaw });
        await page.screenshot({ path: path.join(out, `${name}-${view}.png`) });
        await page.close();
      }
    }
  } finally { await browser.close(); }
}

// Opens a scene's cutaway and zooms toward a point of the screen with the wheel, as a person looking closer does, then
// shoots it; `turn` turns the camera that much first. Each look is `x,y,notches[,turn]`.
async function look(origin: string, out: string, name: string, looks: string[]): Promise<void> {
  const scene = scenes[name];
  if (!scene) throw Error(`no scene ${name}`);
  const browser = await launchChrome();
  try {
    for (const [i, spec] of looks.entries()) {
      const [x = 640, y = 400, notches = 6, yaw = .6] = spec.split(",").map(Number);
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
      await open(page, origin, scene, { ...scene.camera, zoom: (scene.camera.zoom ?? 1) * .8, tilt: .62, yaw });
      await page.mouse.move(x, y);
      for (let n = 0; n < notches; n++) { await page.mouse.wheel(0, -120); await waitFrames(page, 6); }
      await waitFrames(page, 30);
      await page.screenshot({ path: `${out}-${i}.png` });
      await page.close();
    }
  } finally { await browser.close(); }
}

// Opens a scene at `time`, zooms toward a point as `look` does, plays it and shoots a frame every `everyMs`: a strip of
// people at work (a cook at the stove, a climber on the stairs). With several times (`07:55,07:56`) it opens the scene
// at each in turn instead, paused, so a use that lasts a few minutes of the day shows for certain.
async function strip(origin: string, out: string, name: string, [time = "08:00", at = "640,400,40", count = "8", everyMs = "1500"]: string[]): Promise<void> {
  const scene = scenes[name];
  if (!scene) throw Error(`no scene ${name}`);
  const [x = 640, y = 400, notches = 40, yaw = .6] = at.split(",").map(Number);
  const times = time.split(",");
  const browser = await launchChrome();
  const shoot = async (page: Page, i: number): Promise<void> => { await page.screenshot({ path: `${out}-${String(i).padStart(2, "0")}.png` }); };
  const openAt = async (at: string): Promise<Page> => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
    await open(page, origin, { ...scene, time: at }, { ...scene.camera, zoom: (scene.camera.zoom ?? 1) * .8, tilt: .62, yaw });
    await page.mouse.move(x, y);
    for (let n = 0; n < notches; n++) { await page.mouse.wheel(0, -120); await waitFrames(page, 6); }
    await waitFrames(page, 30);
    return page;
  };
  try {
    if (times.length > 1) {
      for (const [i, at] of times.entries()) { const page = await openAt(at); await shoot(page, i); await page.close(); }
      return;
    }
    const page = await openAt(time);
    // The capture styles hide the dock, so press its play button from the page.
    await page.evaluate(() => document.querySelector<HTMLButtonElement>('button[aria-label="Play live simulation"]')?.click());
    // Shoot from the clock's next minute on, when what `time` leads up to starts.
    const minute = (text: string): number => { const [h = 0, m = 0] = text.split(":").map(Number); return h * 60 + m; };
    const opened = minute(await page.locator(".live-time").first().textContent() ?? time);
    await page.waitForFunction((from) => { const [h = 0, m = 0] = (document.querySelector(".live-time")?.textContent ?? "").split(":").map(Number);
      return h * 60 + m > from; }, opened, { timeout: 120_000, polling: 50 });
    for (let i = 0; i < Number(count); i++) {
      await page.evaluate((ms) => new Promise((done) => setTimeout(done, ms)), Number(everyMs));
      await shoot(page, i);
      console.log(i, await page.locator(".live-time").first().textContent());
    }
    await page.close();
  } finally { await browser.close(); }
}

const [mode, given = "http://127.0.0.1:56720/", out = "probe-out", only = "", ...rest] = process.argv.slice(2);
if (process.argv[1]?.endsWith("interior-kit-probe.ts")) {
  const site = given === "dist" ? await serveDist() : null;
  const origin = site ? site.origin : given;
  try {
    if (mode === "frames") await frames(origin, out);
    else if (mode === "shots") await shots(origin, out, only.split(",").filter(Boolean));
    else if (mode === "look") await look(origin, out, only, rest);
    else if (mode === "strip") await strip(origin, out, only, rest);
    else throw Error("Usage: interior-kit-probe.ts frames|shots <origin|dist> <out> [scenes]");
  } finally { await site?.close(); }
}
