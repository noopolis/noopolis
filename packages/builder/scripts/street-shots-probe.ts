// Measures Amsterdam's street-level shots against a sky shot, the same way on any branch.
// Usage (from packages/builder, with Chrome; NOOPOLIS_GPU=1 on a Linux GPU machine):
//   node --conditions=noopolis-source scripts/street-shots-probe.ts <origin|dist> <out-dir>
// For each shot it reports frame gaps, the main-thread work in each animation frame, GPU time per frame where the GPU
// offers timer queries, draw calls and triangles per frame (all, and into other framebuffers such as the sun's shadow
// map), and the functions that spent the most main-thread time. Shots: a sky view, a followed person at street level
// and over the shoulder, and the city tour's own chapters, told apart by the pane's `data-camera-shot`. It also writes
// a screenshot of each fixed shot, and for each frame over 33 ms what ran in it (by the sampled profile).
// PROBE_QUICK=1 shortens every timed stretch fourfold; PROBE_FOLLOW=0 skips the followed people, PROBE_TOUR=0 the
// tour and PROBE_TOUR=platform all of it after its platform shot.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { CDPSession, Page } from "playwright-core";
import { emptyWorkspace } from "@noopolis/model";
import { amsterdamSociety } from "../src/simulation/cities/index.ts";
import { launchChrome } from "./chrome-driver.ts";
import { serveDist } from "./static-site-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

interface Frame { at: number; gap: number; work: number; gpu: number; draws: number; tris: number; offDraws: number; offTris: number; shot: string }
const span = (ms: number): number => process.env["PROBE_QUICK"] ? ms / 4 : ms;

const arm = (): void => {
  type Rec = { at: number; work: number; draws: number; tris: number; offDraws: number; offTris: number; shot: string; gpu: number };
  const frames: Rec[] = [], gaps = new Map<number, number>();
  let open = false, last = 0, gl: WebGL2RenderingContext | null = null, offscreen = false;
  let timer: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null = null;
  let current: Rec | null = null;
  const pending: [WebGLQuery, Rec][] = [];
  const getContext = HTMLCanvasElement.prototype.getContext;
  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", { configurable: true, value(this: HTMLCanvasElement, type: string, options?: unknown) {
    const context = (getContext as (this: HTMLCanvasElement, t: string, o?: unknown) => RenderingContext | null).call(this, type, options);
    if (type === "webgl2" && context && !gl && this.id === "orbit") {
      gl = context as WebGL2RenderingContext;
      timer = gl.getExtension("EXT_disjoint_timer_query_webgl2") as typeof timer;
    }
    return context;
  } });
  const proto = WebGL2RenderingContext.prototype;
  const bind = proto.bindFramebuffer;
  Object.defineProperty(proto, "bindFramebuffer", { configurable: true, value(this: WebGL2RenderingContext, target: number, fb: WebGLFramebuffer | null) {
    if (this === gl && target !== this.READ_FRAMEBUFFER) offscreen = fb !== null;
    bind.call(this, target, fb);
  } });
  const count = (mode: number, n: number, instances: number): void => {
    if (!current) return;
    const tris = mode === 4 ? n / 3 : mode === 5 || mode === 6 ? Math.max(0, n - 2) : 0;
    current.draws++; current.tris += tris * instances;
    if (offscreen) { current.offDraws++; current.offTris += tris * instances; }
  };
  for (const name of ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced"] as const) {
    const draw = proto[name] as (...args: unknown[]) => void;
    const instanced = name.endsWith("Instanced");
    Object.defineProperty(proto, name, { configurable: true, value(this: WebGL2RenderingContext, ...args: unknown[]) {
      if (this === gl) {
        const mode = args[0] as number, n = (name.startsWith("drawArrays") ? args[2] : args[1]) as number;
        count(mode, n, instanced ? (args[name === "drawArraysInstanced" ? 3 : 4] as number) : 1);
      }
      draw.apply(this, args);
    } });
  }
  const poll = (): void => {
    if (!gl || !timer) return;
    while (pending.length) {
      const [query, rec] = pending[0]!;
      if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) break;
      pending.shift();
      if (!gl.getParameter(timer.GPU_DISJOINT_EXT)) rec.gpu += Number(gl.getQueryParameter(query, gl.QUERY_RESULT)) / 1e6;
      gl.deleteQuery(query);
    }
  };
  const native = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (callback: FrameRequestCallback) => native((time) => {
    const started = performance.now();
    let rec: Rec | null = null, query: WebGLQuery | null = null;
    if (open) {
      rec = frames.find((f) => f.at === time) ?? null;
      if (!rec) {
        rec = { at: time, work: 0, draws: 0, tris: 0, offDraws: 0, offTris: 0, gpu: 0,
          shot: document.querySelector<HTMLElement>(".orbit-pane")?.dataset["cameraShot"] ?? "none" };
        frames.push(rec);
      }
      current = rec;
      if (gl && timer && pending.length < 64) { query = gl.createQuery(); if (query) gl.beginQuery(timer.TIME_ELAPSED_EXT, query); }
    }
    try { return callback(time); } finally {
      if (query && gl && timer && rec) { gl.endQuery(timer.TIME_ELAPSED_EXT); pending.push([query, rec]); }
      if (rec) rec.work += performance.now() - started;
      current = null;
    }
  });
  const tick = (now: number): void => {
    if (open && last) gaps.set(now, now - last);
    last = now;
    poll();
    native(tick);
  };
  native(tick);
  Object.assign(window, {
    // Busy for a few milliseconds under a name the profile shows, so its samples can be set on the page's clock.
    __probeMark: function probeMarkBusy(): number { const start = performance.now(); while (performance.now() - start < 4); return start; },
    __probeBegin: () => { open = true; frames.length = 0; gaps.clear(); last = 0; },
    __probeEnd: () => {
      open = false;
      return { timer: !!timer, frames: frames.filter((f) => gaps.has(f.at)).map((f) => ({ at: f.at, gap: gaps.get(f.at)!, work: f.work, gpu: f.gpu,
        draws: f.draws, tris: f.tris, offDraws: f.offDraws, offTris: f.offTris, shot: f.shot })) };
    },
  });
};

const pct = (values: number[], p: number): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return Math.round((sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1))] ?? 0) * 10) / 10;
};
function summary(frames: Frame[]) {
  const of = (k: keyof Omit<Frame, "shot" | "at">) => frames.map((f) => f[k]);
  const gaps = of("gap");
  return { frames: frames.length, gapMedian: pct(gaps, .5), gapP95: pct(gaps, .95), gapMax: pct(gaps, 1),
    over33: gaps.filter((g) => g > 34).length, workMedian: pct(of("work"), .5), workP95: pct(of("work"), .95),
    gpuMedian: pct(of("gpu"), .5), gpuP95: pct(of("gpu"), .95), drawsMedian: pct(of("draws"), .5),
    trisMedianK: Math.round(pct(of("tris"), .5) / 1000), shadowDrawsMedian: pct(of("offDraws"), .5),
    shadowTrisMedianK: Math.round(pct(of("offTris"), .5) / 1000) };
}

interface ProfileNode { id: number; callFrame: { functionName: string; url: string; lineNumber: number }; children?: number[] }
interface Profile { nodes: ProfileNode[]; samples: number[]; timeDeltas: number[] }
// Self time by function, the top entries, in milliseconds over the whole stretch.
function hotspots(profile: Profile, top = 18): [string, number][] {
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const self = new Map<string, number>();
  profile.samples.forEach((id, i) => {
    const node = byId.get(id);
    if (!node) return;
    const { functionName, url, lineNumber } = node.callFrame;
    const file = url.replace(/^.*\/(src|node_modules)\//, "").replace(/\?.*$/, "");
    const key = (functionName || "(anon)") + " " + (file || "(native)") + (file ? ":" + (lineNumber + 1) : "");
    self.set(key, (self.get(key) ?? 0) + (profile.timeDeltas[i] ?? 0) / 1000);
  });
  return [...self].sort((a, b) => b[1] - a[1]).slice(0, top).map(([k, v]) => [k, Math.round(v)]);
}

// Each sample's time on the page's clock (performance.now), set by the marker's first sample.
function sampleTimes(profile: Profile & { startTime: number }, mark: number): number[] | null {
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const times: number[] = [];
  let t = profile.startTime;
  for (const delta of profile.timeDeltas) times.push((t += delta) / 1000);
  const first = profile.samples.findIndex((id) => byId.get(id)?.callFrame.functionName === "probeMarkBusy");
  return first < 0 ? null : times.map((at) => at - times[first]! + mark);
}
// What ran in each long frame: the frame's own numbers and the functions that took its time, by self time.
function longFrames(frames: Frame[], profile: (Profile & { startTime: number }) | null, mark: number) {
  const times = profile ? sampleTimes(profile, mark) : null;
  return frames.filter((f) => f.gap > 34).map((f) => {
    const { at, gap, work, gpu, draws, shot } = f;
    let top: [string, number][] = [];
    if (profile && times) {
      const inside = profile.samples.map((id, i) => times[i]! > at - gap && times[i]! <= at ? id : -1).filter((id) => id >= 0);
      top = hotspots({ ...profile, samples: inside, timeDeltas: inside.map(() => 250) }, 8).filter(([, ms]) => ms > 0);
    }
    return { at: Math.round(at), gap: Math.round(gap), work: Math.round(work), gpu: Math.round(gpu * 10) / 10, draws, shot, top };
  });
}

// PROBE_PROFILE=0 samples no profile: the sampling profiler itself adds main-thread time to every frame.
async function measure(page: Page, cdp: CDPSession, run: () => Promise<void>, profile = process.env["PROBE_PROFILE"] !== "0") {
  if (profile) { await cdp.send("Profiler.setSamplingInterval", { interval: 250 }); await cdp.send("Profiler.start"); }
  const mark = profile ? await page.evaluate(() => (window as unknown as { __probeMark(): number }).__probeMark()) : 0;
  await page.evaluate(() => (window as unknown as { __probeBegin(): void }).__probeBegin());
  await run();
  const sample = await page.evaluate(() => (window as unknown as { __probeEnd(): { timer: boolean; frames: Frame[] } }).__probeEnd());
  const stopped = profile ? ((await cdp.send("Profiler.stop")) as { profile: Profile & { startTime: number } }).profile : null;
  return { sample, cpu: stopped ? hotspots(stopped) : [], long: longFrames(sample.frames, stopped, mark) };
}
const idle = (page: Page, ms: number): Promise<unknown> => page.evaluate((t) => new Promise((done) => setTimeout(done, t)), ms);
const settled = (page: Page): Promise<unknown> => page.waitForFunction(
  () => document.querySelector(".orbit-pane")?.getAttribute("data-map-tiles-pending") === "0", undefined, { timeout: 60000 }).catch(() => undefined);

async function open(page: Page, origin: string): Promise<void> {
  const project = amsterdamSociety();
  const view = { view: "3d", cityVersion: 2, canvasLayout: 2, focus: project.id, selected: project.rootGroupId || project.id,
    cityAnchor: [-150, 4, -38], yaw: -0.12, tilt: 0.2, zoom: 30, orbitPan: { x: 0, y: 0 }, outline: false,
    inspectorOpen: false, cityTourSeen: true, cityTourOffer: true };
  await page.addInitScript(({ key, value }) => sessionStorage.setItem(key, value), { key: "noopolis.view.v2." + project.id, value: JSON.stringify(view) });
  await page.addInitScript(arm);
  const url = origin + "canvas/?project=" + project.id + "&quality=high#world";
  await openWithWorkspace(page, url, { ...emptyWorkspace(), active: project.id, societies: [project] });
  await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 180000 });
  await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached", timeout: 180000 });
}

async function jumpTo(page: Page, minute: number): Promise<void> {
  const clock = page.getByRole("button", { name: "Show session activity" });
  if (await clock.getAttribute("aria-expanded") !== "true") await clock.click();
  await page.locator(".activity-time-chip:not([disabled])").click();
  await page.locator(".activity-time-input").fill(String(Math.floor(minute / 60)).padStart(2, "0") + ":" + String(minute % 60).padStart(2, "0"));
  await page.locator(".activity-jump-btn").click();
  await page.waitForFunction((want) => {
    const dock = document.querySelector<HTMLElement>(".live-dock");
    const match = /(\d{2}):(\d{2})/.exec(dock?.querySelector(".live-time")?.textContent ?? "");
    return dock?.getAttribute("aria-busy") === "false" && !!match && Math.abs(Number(match[1]) * 60 + Number(match[2]) - want) <= 3;
  }, minute, { timeout: 300000 });
  if (await clock.getAttribute("aria-expanded") === "true") await clock.click();
}

async function shoot(page: Page, mode: string): Promise<void> {
  const button = page.locator('.map-dock-shots button[data-shot="' + mode + '"]');
  await button.waitFor({ state: "visible", timeout: 30000 });
  await button.click();
  await page.waitForFunction((m) => document.querySelector<HTMLElement>(".orbit-pane")?.dataset["cameraShot"] === m, mode, { timeout: 10000 });
}

async function main(origin: string, out: string): Promise<void> {
  await mkdir(out, { recursive: true });
  const site = origin === "dist" ? await serveDist() : null;
  const base = site ? site.origin : origin;
  const browser = await launchChrome();
  const result: Record<string, unknown> = {};
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: Number(process.env["PROBE_DPR"] ?? 1) });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Profiler.enable");
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await open(page, base);
    await jumpTo(page, Number(process.env["PROBE_MINUTE"] ?? 7 * 60 + 20));
    const play = page.getByRole("button", { name: "Play live simulation" });
    if (await play.count()) await play.click();
    await page.locator(".city-story-resume").waitFor({ state: "attached", timeout: 60000 });
    await settled(page);
    const record = async (name: string, run: () => Promise<void>, shot = true): Promise<void> => {
      const { sample, cpu, long } = await measure(page, cdp, run);
      const counts = await page.evaluate(() => {
        const d = document.querySelector<HTMLElement>(".orbit-pane")?.dataset ?? {};
        return { drawnWalkers: d["drawnWalkers"], robots: d["drawnWalkerRobots"], dots: d["drawnWalkerDots"], looks: d["drawnBodyLooks"], vehicles: d["liveVehicles"] };
      });
      result[name] = { ...summary(sample.frames), timer: sample.timer, counts, cpu, long };
      if (shot) await page.locator(".orbit-pane").screenshot({ path: path.join(out, name + ".png") });
      console.log(name, JSON.stringify(result[name]));
    };
    const shotIs = (mode: string, timeout: number): Promise<boolean> => page.waitForFunction((m) =>
      document.querySelector<HTMLElement>(".orbit-pane")?.dataset["cameraShot"] === m, mode, { timeout }).then(() => true, () => false);
    // Followed people first: the tour's platform camera holds its stop until the next follow takes the camera.
    for (const [who, id] of process.env["PROBE_FOLLOW"] === "0" ? [] : [["ingrid", "ingrid-visser"], ["mei", "mei-chen"]] as const) {
      await page.evaluate((agent) => window.dispatchEvent(new CustomEvent("noopolis:follow-agent", { detail: { id: agent } })), id);
      for (const mode of ["sky", "street", "shoulder"]) {
        await shoot(page, mode);
        await idle(page, 2500);
        await settled(page);
        await record(who + "-" + mode, () => idle(page, span(8000)).then(() => undefined));
      }
      await page.evaluate(() => window.dispatchEvent(new CustomEvent("noopolis:follow-agent", { detail: { id: null } })));
    }
    await page.evaluate(() => window.dispatchEvent(new CustomEvent("noopolis:camera-pose", { detail: {
      cityAnchor: [-150, 4, -38], yaw: -0.12, tilt: 0.2, zoom: 30, orbitPan: { x: 0, y: 0 } } })));
    await settled(page);
    await record("sky-overview", () => idle(page, span(8000)).then(() => undefined));
    if (process.env["PROBE_TOUR"] !== "0") {
      // The tour's own card waits for a project opened new; its resume button starts the same tour. Its first platform
      // shot is held still for a fixed sample, then the rest of the tour is sampled by shot.
      await page.evaluate(() => document.querySelector<HTMLButtonElement>(".city-story-resume")?.click());
      if (await shotIs("platform", 180000)) {
        await idle(page, 2500);
        await record("tour-platform", () => idle(page, span(8000)).then(() => undefined));
      }
      if (process.env["PROBE_TOUR"] === "platform") { result["errors"] = errors; await writeFile(path.join(out, "frames.json"), JSON.stringify(result, null, 2)); return; }
      const { sample, cpu, long } = await measure(page, cdp, () => idle(page, span(120000)).then(() => undefined));
      const shots = new Map<string, Frame[]>();
      for (const f of sample.frames) shots.set(f.shot, [...shots.get(f.shot) ?? [], f]);
      result["tour"] = { all: summary(sample.frames), timer: sample.timer, cpu, long,
        byShot: Object.fromEntries([...shots].map(([k, v]) => [k, summary(v)])) };
      console.log("tour", JSON.stringify(result["tour"]));
      await page.locator(".city-story-stop").click();
    }
    result["errors"] = errors;
    await writeFile(path.join(out, "frames.json"), JSON.stringify(result, null, 2));
  } finally { await browser.close(); await site?.close(); }
}

const [origin = "http://127.0.0.1:56680/", out = "probe-out"] = process.argv.slice(2);
if (process.argv[1]?.endsWith("street-shots-probe.ts")) await main(origin, out);
