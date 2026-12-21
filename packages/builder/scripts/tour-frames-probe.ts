// Plays Amsterdam's city tour the way a first-time visitor sees it (the project opened new from the Library: the clock
// at 07:00 at sixty times real time, then the tour) and records every frame of it, the same way on any branch.
// Usage (from packages/builder, with Chrome; NOOPOLIS_GPU=1 on a Linux GPU machine):
//   node --conditions=noopolis-source scripts/tour-frames-probe.ts <origin|dist> <out-dir>
// Writes <out-dir>/tour.json: the whole tour, the tour after its first shot and each shot on its own (frame gaps p95,
// p99 and max, frames over 20 and 33 ms, long tasks, shader compile time, GPU uploads, garbage collections, worker
// messages), what ran in each frame over 33 ms (by the sampled profile), and the long tasks. PROBE_SHEET=1 instead
// takes a screenshot PROBE_SHEET_MS (3.5 s) into each shot once its veil lifts (sheet-<n>.png), records the story
// card and message bubbles shown, and lists every visible frame whose street eye stood in a wall or lost its subject
// behind one (tour-shot-sight.ts).
// PROBE_TOUR_MS caps the tour (default five minutes); PROBE_PROFILE=0 samples no profile; PROBE_LIGHT=1 leaves WebGL
// unwrapped (no draw, upload or GPU counts) for frame times undisturbed by the probe. `visible` leaves out the frames
// behind a cut's veil; `slow` lists the long animation frames with the scripts that ran in them. PROBE_NO_GPU=1 hides
// WebGPU from the page, so the film writes no live messages and loads no browser model. PROBE_WARM=1 first plays the
// tour once in the same browser profile, so the measured tour finds the browser model in the cache.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Page } from "playwright-core";
import { emptyWorkspace } from "@noopolis/model";
import { registryDocument } from "../src/simulation/catalog/index.ts";
import { launchChrome } from "./chrome-driver.ts";
import { armFrames, measure, summary, type Frame, type LongTask } from "./frame-probe-driver.ts";
import { serveDist } from "./static-site-driver.ts";
import { blockedEyes, sampleEyes } from "./tour-shot-sight.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

const CAP = Number(process.env["PROBE_TOUR_MS"] ?? 300000), SHEET_MS = Number(process.env["PROBE_SHEET_MS"] ?? 3500);

async function open(page: Page, origin: string): Promise<void> {
  // Amsterdam as the Library opens it, with its mix of bodies.
  const project = registryDocument("society/amsterdam");
  project.liveSession = { ...project.liveSession, startMinute: 7 * 60, speed: 60 };
  const view = { view: "3d", cityVersion: 2, canvasLayout: 2, focus: project.id, selected: project.rootGroupId || project.id,
    outline: false, inspectorOpen: false, cityTourOffer: true };
  await page.addInitScript(({ key, value }) => sessionStorage.setItem(key, value), { key: "noopolis.view.v2." + project.id, value: JSON.stringify(view) });
  await page.addInitScript(armFrames, process.env["PROBE_LIGHT"] === "1");
  if (process.env["PROBE_NO_GPU"] === "1") await page.addInitScript(() => Object.defineProperty(Navigator.prototype, "gpu", { get: () => undefined }));
  const url = origin + "canvas/?project=" + project.id + "&quality=high#world";
  await openWithWorkspace(page, url, { ...emptyWorkspace(), active: project.id, societies: [project] });
  await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 180000 });
  await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached", timeout: 180000 });
  await page.locator(".city-story-resume").waitFor({ state: "attached", timeout: 60000 });
  await page.waitForFunction(() => document.querySelector(".orbit-pane")?.getAttribute("data-map-tiles-pending") === "0", undefined, { timeout: 60000 });
}
// The tour card's Play and the story card's Resume start the same tour.
const play = (page: Page): Promise<void> => page.evaluate(() => document.querySelector<HTMLButtonElement>(".city-story-resume")?.click());

// Waits for the tour to end, or the cap.
const ended = (page: Page): Promise<unknown> => page.waitForFunction(() =>
  ["complete", "stopped"].includes(document.querySelector<HTMLElement>(".orbit-pane")?.dataset["tour"] ?? ""), undefined, { timeout: CAP }).catch(() => undefined);

const label = (page: Page): Promise<string> => page.evaluate(() => {
  const d = document.querySelector<HTMLElement>(".orbit-pane")?.dataset ?? {};
  return d["tourShot"] ?? (d["tourChapters"] ? "chapter-" + d["tourChapters"] + "-" + (d["tourChapter"] ?? "") : d["tour"] ?? "none");
});

async function sheet(page: Page, out: string): Promise<{ shot: string; at: number; card: string; bubbles: string[]; following: string; cutaway: string }[]> {
  const shots: { shot: string; at: number; card: string; bubbles: string[]; following: string; cutaway: string }[] = [];
  const start = Date.now();
  await page.evaluate(sampleEyes);
  await play(page);
  let seen = "";
  while (Date.now() - start < CAP) {
    const tour = await page.evaluate(() => document.querySelector<HTMLElement>(".orbit-pane")?.dataset["tour"] ?? "");
    if (tour === "complete" || tour === "stopped") break;
    const now = await label(page);
    if (now !== seen) {
      seen = now;
      // Once the cut's veil lifts, and long enough in for the shot's message to be written.
      await page.waitForFunction(() => !/^(in|dark)$/.test(document.querySelector<HTMLElement>(".orbit-pane")?.dataset["tourVeil"] ?? ""), undefined, { timeout: 15000 });
      await page.evaluate((ms) => new Promise((done) => setTimeout(done, ms)), SHEET_MS);
      const n = shots.length + 1, file = "sheet-" + String(n).padStart(2, "0") + ".png";
      await page.locator(".orbit-pane").screenshot({ path: path.join(out, file) });
      const text = await page.evaluate(() => ({
        card: document.querySelector(".city-story")?.textContent?.replace(/\s+/g, " ").trim() ?? "",
        bubbles: Array.from(document.querySelectorAll(".tour-message"), (b) => b.textContent?.replace(/\s+/g, " ").trim() ?? ""),
        // Who the shot follows and which building it has open, to check against the names its words use.
        following: document.querySelector<HTMLElement>(".orbit-pane")?.dataset["following"] ?? "",
        cutaway: document.querySelector<HTMLElement>(".orbit-pane")?.dataset["cutaway"] ?? "",
      }));
      shots.push({ shot: now, at: Math.round((Date.now() - start) / 1000), ...text });
      console.log(file, now, JSON.stringify(text));
    }
    await page.evaluate(() => new Promise((done) => setTimeout(done, 250)));
  }
  return shots;
}

async function main(origin: string, out: string): Promise<void> {
  await mkdir(out, { recursive: true });
  const site = origin === "dist" ? await serveDist() : null;
  const browser = await launchChrome();
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: Number(process.env["PROBE_DPR"] ?? 1) });
    if (process.env["PROBE_WARM"] === "1") {
      const warm = await context.newPage();
      await open(warm, site ? site.origin : origin);
      await play(warm);
      await ended(warm);
      await warm.close();
    }
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await open(page, site ? site.origin : origin);
    if (process.env["PROBE_SHEET"]) {
      const shots = await sheet(page, out);
      // Every visible frame with the street eye in a wall or a wall hiding its subject.
      const eyes = await page.evaluate(() => window.eyeSamples ?? []);
      const blocked = blockedEyes(eyes, "amsterdam");
      console.log("eye frames", eyes.length, "blocked", blocked.length, JSON.stringify(blocked.slice(0, 5)));
      await writeFile(path.join(out, "sheet.json"), JSON.stringify({ shots, eyeFrames: eyes.length, blocked, errors }, null, 2));
      return;
    }
    const cdp = await page.context().newCDPSession(page);
    if (process.env["PROBE_PROFILE"] !== "0") await cdp.send("Profiler.enable");
    const started = Date.now();
    const { sample, cpu, long } = await measure(page, cdp, async () => { await play(page); await ended(page); });
    const seconds = Math.round((Date.now() - started) / 1000);
    const order: string[] = [];
    for (const f of sample.frames) if (order.at(-1) !== f.tour) order.push(f.tour);
    const first = sample.frames.find((f) => f.tour !== "playing" && f.tour !== "offer")?.tour;
    const firstEnd = sample.frames.findIndex((f, i) => i > 0 && f.tour !== first && sample.frames[i - 1]?.tour === first);
    const after = firstEnd < 0 ? [] : sample.frames.slice(firstEnd), afterAt = after[0]?.at ?? Infinity;
    const byTour = new Map<string, Frame[]>(), tasksBy = new Map<string, LongTask[]>();
    for (const f of sample.frames) byTour.set(f.tour, [...byTour.get(f.tour) ?? [], f]);
    for (const t of sample.tasks) tasksBy.set(t.tour, [...tasksBy.get(t.tour) ?? [], t]);
    const result = {
      seconds, timer: sample.timer, order,
      all: summary(sample.frames, sample.tasks),
      afterFirstShot: summary(after, sample.tasks.filter((t) => t.at >= afterAt)),
      // The frames the viewer saw: not those behind the veil of a cut or a jump of the clock.
      visible: summary(after.filter((f) => !f.veil)),
      byTour: Object.fromEntries([...byTour].map(([k, v]) => [k, { seconds: Math.round(v.reduce((a, f) => a + f.gap, 0) / 1000), ...summary(v, tasksBy.get(k)) }])),
      cpu, long, tasks: sample.tasks, slow: sample.slow, errors,
      timeline: sample.frames.map((f) => [Math.round(f.at), Math.round(f.gap * 10) / 10, Math.round(f.work * 10) / 10, f.tour, f.veil ? 1 : 0]),
    };
    console.log(JSON.stringify({ seconds, all: result.all, afterFirstShot: result.afterFirstShot, visible: result.visible }));
    await writeFile(path.join(out, "tour.json"), JSON.stringify(result, null, 1));
  } finally { await browser.close(); await site?.close(); }
}

const [origin = "dist", out = "tour-probe"] = process.argv.slice(2);
if (process.argv[1]?.endsWith("tour-frames-probe.ts")) await main(origin, out);
