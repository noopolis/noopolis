// Measures how smoothly Amsterdam plays the way a person uses it, the same way on any branch, for frame-rate work.
// Usage (from packages/builder, with Chrome; NOOPOLIS_GPU=1 on a Linux GPU machine):
//   node --conditions=noopolis-source scripts/amsterdam-lag-probe.ts <origin|dist> [out.json]
// After the city loads it plays the live session at 1x over the whole city, orbits at 10x, pans at 60x, wheels
// from the whole city down to a street, holds at street level, opens the Oude Kerk cutaway, closes it, jumps to
// night and flies over the city, then plays on at 60x while orbiting slowly. It prints, for each stretch and for
// all of them, the frame time p50, p95, p99 and max, the frames over 20 ms and 33 ms, the long tasks (with the
// scripts the browser blames in long animation frames) and the JS heap at the start and the end (before and after a
// garbage collection). PROBE_SCALE sets the device scale (2, a Retina screen, by default), PROBE_SPAN stretches
// every timed stretch (1 by default; 0.1 checks the probe itself), PROBE_LONG the last stretch in seconds (60).
// PROBE_TRACE=<file> also writes a Chrome trace with CPU samples, which perf-trace-blame.ts reads.
// NOOPOLIS_CPU_THROTTLE=4 slows the main thread fourfold, standing in for a laptop. Unless PROBE_BERLIN=0 it then
// opens Berlin and follows the first 20 s of its city tour (map tiles stream in as the camera lands on the street),
// traced to <file>.berlin.json under PROBE_TRACE. PROBE_AMSTERDAM=0 skips Amsterdam and measures Berlin alone.
import { writeFile } from "node:fs/promises";
import type { CDPSession, Page } from "playwright-core";
import { launchChrome } from "./chrome-driver.ts";
import { emptyWorkspace } from "@noopolis/model";
import { amsterdamSociety, berlinSociety } from "../src/simulation/cities/index.ts";
import { jumpTo, setPose, settled, type Pose } from "./amsterdam-look-probe.ts";
import { choosePlace } from "./place-finder-driver.ts";
import { serveDist } from "./static-site-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

const SCALE = Number(process.env["PROBE_SCALE"]) || 2;
const SPAN = Number(process.env["PROBE_SPAN"]) || 1;
const LONG_S = Number(process.env["PROBE_LONG"]) || 60;
const ms = (value: number): number => Math.round(value * SPAN);
const NIGHT = 22 * 60 + 30;
const OVERVIEW: Pose = { anchor: [-60, 5, -14], yaw: 0.35, tilt: 0.42, zoom: 1.5 };
const MID: Pose = { anchor: [-150, 4, -38], yaw: -0.12, tilt: 0.2, zoom: 30 };
const TOUR: Pose[] = [
  { anchor: [-262, 9, -66], yaw: -0.62, tilt: 0.3, zoom: 17 },
  { anchor: [-150, 7, -38], yaw: -0.12, tilt: 0.28, zoom: 14.5 },
  { anchor: [-48, 5, -4], yaw: 0.32, tilt: 0.27, zoom: 17.5 },
  { anchor: [60, 5, 40], yaw: 0.8, tilt: 0.3, zoom: 16 },
];

// Runs in the page before its own code: frame gaps from an animation-frame loop of its own, long tasks and long
// animation frames with their blamed scripts, each tagged with the stretch it fell in.
const instrument = (): void => {
  type Script = { source: string; fn: string; invoker: string; ms: number };
  const state = { phase: "", last: 0, gaps: [] as [string, number][], tasks: [] as [string, number, number][],
    frames: [] as { phase: string; ms: number; blocking: number; scripts: Script[] }[] };
  const loop = (now: number): void => {
    if (state.phase && state.last) state.gaps.push([state.phase, now - state.last]);
    state.last = now;
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) if (state.phase) state.tasks.push([state.phase, Math.round(entry.startTime), Math.round(entry.duration)]);
  }).observe({ type: "longtask", buffered: false });
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (!state.phase || entry.duration < 50) continue;
        const frame = entry as PerformanceEntry & { blockingDuration: number; scripts: { sourceURL: string; sourceFunctionName: string; invoker: string; duration: number }[] };
        state.frames.push({ phase: state.phase, ms: Math.round(frame.duration), blocking: Math.round(frame.blockingDuration),
          scripts: frame.scripts.filter((s) => s.duration >= 5).map((s) => ({ source: s.sourceURL.split("/").pop() ?? "", fn: s.sourceFunctionName, invoker: s.invoker, ms: Math.round(s.duration) })) });
      }
    }).observe({ type: "long-animation-frame", buffered: false });
  } catch { /* older Chrome: long tasks only */ }
  Object.assign(window, {
    __lagPhase: (name: string) => { state.phase = name; state.last = 0; performance.mark("lag:" + (name || "between")); },
    __lagTake: () => state,
  });
};

type State = { gaps: [string, number][]; tasks: [string, number, number][]; frames: { phase: string; ms: number; blocking: number; scripts: { source: string; fn: string; invoker: string; ms: number }[] }[] };
const phase = (page: Page, name: string): Promise<void> => page.evaluate((n) => (window as unknown as { __lagPhase(n: string): void }).__lagPhase(n), name);
const idle = (page: Page, wait: number): Promise<unknown> => page.evaluate((w) => new Promise((done) => setTimeout(done, w)), wait);
const frame = (page: Page): Promise<unknown> => page.evaluate(() => new Promise((done) => requestAnimationFrame(done)));

async function speed(page: Page, short: string): Promise<void> {
  await page.locator(".live-speeds button").filter({ hasText: new RegExp("^" + short + "$") }).click();
}

async function play(page: Page): Promise<void> {
  const button = page.getByRole("button", { name: "Play live simulation" });
  if (await button.count()) await button.click();
}

// Drags across the middle of the view along a slow ellipse with the given mouse button for `wait` milliseconds.
async function drag(page: Page, button: "left" | "middle", wait: number, radius: number): Promise<void> {
  const box = await page.locator("#orbit").boundingBox();
  if (!box) throw Error("no #orbit canvas");
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down({ button });
  const start = Date.now();
  while (Date.now() - start < wait) {
    const t = (Date.now() - start) / 1000;
    await page.mouse.move(cx + Math.sin(t * 1.3) * radius, cy + Math.sin(t * 0.7) * radius * 0.4);
    await frame(page);
  }
  await page.mouse.up({ button });
}

async function wheelIn(page: Page, notches: number, gap: number): Promise<void> {
  const box = await page.locator("#orbit").boundingBox();
  if (!box) throw Error("no #orbit canvas");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.55);
  for (let i = 0; i < notches; i++) { await page.mouse.wheel(0, -100); await idle(page, gap); }
}

async function fly(page: Page, path: Pose[], wait: number): Promise<void> {
  await page.evaluate(({ path, wait }) => new Promise<void>((done) => {
    const start = performance.now();
    const step = (): void => {
      const t = Math.min(1, (performance.now() - start) / wait) * (path.length - 1);
      const i = Math.min(path.length - 2, Math.floor(t)), f = t - i, a = path[i]!, b = path[i + 1]!;
      const lerp = (x: number, y: number): number => x + (y - x) * f;
      window.dispatchEvent(new CustomEvent("noopolis:camera-pose", { detail: {
        cityAnchor: [lerp(a.anchor[0], b.anchor[0]), lerp(a.anchor[1], b.anchor[1]), lerp(a.anchor[2], b.anchor[2])],
        yaw: lerp(a.yaw, b.yaw), tilt: lerp(a.tilt, b.tilt), zoom: Math.exp(lerp(Math.log(a.zoom), Math.log(b.zoom))), orbitPan: { x: 0, y: 0 } } }));
      if (performance.now() - start < wait) requestAnimationFrame(step); else done();
    };
    requestAnimationFrame(step);
  }), { path, wait });
}

// Opens the city at a pose with nothing wrapped around the page's own frame callbacks or draw calls.
async function open(page: Page, origin: string, pose: Pose | null, project = amsterdamSociety()): Promise<void> {
  const view = { view: "3d", cityVersion: 2, canvasLayout: 2, focus: project.id, selected: project.rootGroupId || project.id,
    ...pose && { cityAnchor: pose.anchor, yaw: pose.yaw, tilt: pose.tilt, zoom: pose.zoom, orbitPan: { x: 0, y: 0 } }, outline: false,
    inspectorOpen: false, cityTourSeen: true, cityTourOffer: !pose };
  await page.addInitScript(({ key, value }) => sessionStorage.setItem(key, value), { key: "noopolis.view.v2." + project.id, value: JSON.stringify(view) });
  await page.addInitScript(instrument);
  await openWithWorkspace(page, origin + "canvas/?project=" + project.id + "&quality=high#world", { ...emptyWorkspace(), active: project.id, societies: [project] });
  await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 180000 });
  await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached", timeout: 180000 });
}

async function heap(cdp: CDPSession): Promise<{ usedMB: number; afterGcMB: number }> {
  const used = (await cdp.send("Runtime.getHeapUsage")).usedSize;
  await cdp.send("HeapProfiler.collectGarbage");
  const after = (await cdp.send("Runtime.getHeapUsage")).usedSize;
  return { usedMB: Math.round(used / 1e5) / 10, afterGcMB: Math.round(after / 1e5) / 10 };
}

const pct = (sorted: number[], p: number): number => Math.round((sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1))] ?? 0) * 10) / 10;
function stats(gaps: number[], tasks: number[]): Record<string, number> {
  const sorted = [...gaps].sort((a, b) => a - b);
  return { frames: sorted.length, p50: pct(sorted, 0.5), p95: pct(sorted, 0.95), p99: pct(sorted, 0.99), max: pct(sorted, 1),
    over20: sorted.filter((g) => g > 20).length, over33: sorted.filter((g) => g > 33).length,
    longTasks: tasks.length, longestTask: Math.max(0, ...tasks), tasksOver50: tasks.filter((t) => t > 50).length };
}

const take = (page: Page): Promise<State> => page.evaluate(() => (window as unknown as { __lagTake(): State }).__lagTake());

const TRACED = ["devtools.timeline", "disabled-by-default-devtools.timeline", "disabled-by-default-v8.cpu_profiler", "v8.execute", "toplevel", "blink.user_timing"];

// Opens Berlin and follows the first stretch of its city tour from the moment it starts.
async function berlinTour(browser: Awaited<ReturnType<typeof launchChrome>>, origin: string): Promise<State> {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: SCALE });
  await open(page, origin, null, berlinSociety());
  await page.locator(".city-story-resume").waitFor({ state: "attached", timeout: 60000 });
  await page.evaluate(() => document.querySelector<HTMLButtonElement>(".city-story-resume")?.click());
  const trace = process.env["PROBE_TRACE"];
  if (trace) await browser.startTracing(page, { path: trace.replace(/(\.json)?$/, ".berlin.json"), screenshots: false, categories: TRACED });
  await page.locator('.orbit-pane[data-tour="playing"]').waitFor({ timeout: 60000 });
  await phase(page, "berlin-tour");
  await idle(page, ms(20000));
  await phase(page, "");
  if (trace) await browser.stopTracing();
  const state = await take(page);
  await page.close();
  return state;
}

// Sums the blamed scripts of every long animation frame, most expensive first.
function blame(frames: State["frames"]): string[] {
  const total = new Map<string, number>();
  for (const f of frames) for (const s of f.scripts) {
    const key = s.invoker + " > " + (s.fn || "?") + " (" + s.source + ")";
    total.set(key, (total.get(key) ?? 0) + s.ms);
  }
  return [...total].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([key, value]) => value + " ms  " + key);
}

// Plays Amsterdam through its stretches: the frames, how long it took to load and the heap at the start and the end.
async function amsterdam(browser: Awaited<ReturnType<typeof launchChrome>>, origin: string) {
  {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: SCALE });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const started = Date.now();
    await open(page, origin, OVERVIEW);
    await settled(page);
    const loadMs = Date.now() - started;
    const cdp = await page.context().newCDPSession(page);
    const trace = process.env["PROBE_TRACE"];
    if (trace) await browser.startTracing(page, { path: trace, screenshots: false, categories: TRACED });
    const heapStart = await heap(cdp);
    await play(page);

    await phase(page, "overview-1x");
    await idle(page, ms(8000));
    await phase(page, "orbit-10x");
    await speed(page, "10×");
    await drag(page, "left", ms(10000), 260);
    await phase(page, "pan-60x");
    await speed(page, "60×");
    await drag(page, "middle", ms(8000), 200);
    await phase(page, "");
    await setPose(page, OVERVIEW);
    await settled(page);
    await phase(page, "zoom-in");
    await wheelIn(page, 34, ms(180));
    await phase(page, "street");
    await idle(page, ms(8000));
    await phase(page, "cutaway");
    await choosePlace(page, "oude-kerk");
    await page.locator('.orbit-pane[data-cutaway="oude-kerk"]').waitFor({ timeout: 60000 });
    await idle(page, ms(6000));
    await page.keyboard.press("Escape");
    await idle(page, ms(4000));
    await phase(page, "");
    await jumpTo(page, NIGHT);
    await play(page);
    await setPose(page, MID);
    await settled(page);
    await phase(page, "night-tour");
    await fly(page, TOUR, ms(15000));
    await phase(page, "long-60x");
    await speed(page, "60×");
    await setPose(page, MID);
    await drag(page, "left", ms(LONG_S * 1000), 60);
    await phase(page, "");

    const heapEnd = await heap(cdp);
    if (trace) await browser.stopTracing();
    const state = await take(page);
    await page.close();
    return { state, loadMs, heapStart, heapEnd, errors };
  }
}

async function run(origin: string, out: string | undefined): Promise<void> {
  const site = origin === "dist" ? await serveDist() : null;
  const browser = await launchChrome();
  try {
    const { state, loadMs, heapStart, heapEnd, errors } = process.env["PROBE_AMSTERDAM"] === "0"
      ? { state: { gaps: [], tasks: [], frames: [] } as State, loadMs: 0, heapStart: null, heapEnd: null, errors: [] as string[] }
      : await amsterdam(browser, site ? site.origin : origin);
    if (process.env["PROBE_BERLIN"] !== "0") {
      const berlin = await berlinTour(browser, site ? site.origin : origin);
      state.gaps.push(...berlin.gaps); state.tasks.push(...berlin.tasks); state.frames.push(...berlin.frames);
    }
    const phases = [...new Set(state.gaps.map(([p]) => p))];
    const report: Record<string, unknown> = {
      scale: SCALE, throttle: Number(process.env["NOOPOLIS_CPU_THROTTLE"]) || 1, loadMs, heapStart, heapEnd,
      all: stats(state.gaps.filter(([p]) => !p.startsWith("berlin")).map(([, g]) => g), state.tasks.filter(([p]) => !p.startsWith("berlin")).map(([, , d]) => d)),
      phases: Object.fromEntries(phases.map((p) => [p, stats(state.gaps.filter(([q]) => q === p).map(([, g]) => g), state.tasks.filter(([q]) => q === p).map(([, , d]) => d))])),
      longTasks: state.tasks.filter(([, , d]) => d > 50).map(([p, at, d]) => p + "@" + at + ":" + d),
      blamed: blame(state.frames), errors,
    };
    if (out) await writeFile(out, JSON.stringify({ ...report, longFrames: state.frames }, null, 2));
    console.log(JSON.stringify(report, null, 2));
  } finally { await browser.close(); await site?.close(); }
}

const [origin = "dist", out] = process.argv.slice(2);
if (process.argv[1]?.endsWith("amsterdam-lag-probe.ts")) await run(origin, out);
