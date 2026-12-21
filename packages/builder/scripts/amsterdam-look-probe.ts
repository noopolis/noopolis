// Measures how Amsterdam looks and how fast it draws, the same way on any branch, for look changes.
// Usage (from packages/builder, with Chrome and NOOPOLIS_GPU=1 on a GPU machine):
//   node --conditions=noopolis-source scripts/amsterdam-look-probe.ts shots <origin|dist> <out-dir>
//   node --conditions=noopolis-source scripts/amsterdam-look-probe.ts frames <origin|dist> <out.json>
//   node --conditions=noopolis-source scripts/amsterdam-look-probe.ts marks <origin|dist> <out.json> [loads]
// `shots` writes street, mid and tour height screenshots by day and by night (PROBE_POSES and PROBE_TIMES choose others). `frames` reports frame gaps, the
// main-thread work in each animation frame and, where the GPU offers timer queries, GPU time per frame, at rest,
// along a tour flight and on a fast zoom from the whole city to the street; plus the first map, the first full
// meshes and the bytes loaded. `marks` loads the city several times and reports the median marks. `dist` serves the static build.
// PROBE_CITY=berlin probes Berlin-Mitte on its own poses and paths instead. PROBE_QUERY adds address parameters (such as
// "&look=pixel&cel=1") and PROBE_DPR sets the device pixel ratio (1 by default). PROBE_LOOKS shoots each pose in several
// looks without reloading, as a comma list of looks with "+cel" for cel shading ("current,current+cel,pixel,pixel+cel").
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Page } from "playwright-core";
import { emptyWorkspace } from "@noopolis/model";
import { amsterdamSociety, berlinSociety } from "../src/simulation/cities/index.ts";
import { launchChrome } from "./chrome-driver.ts";
import { serveDist } from "./static-site-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

export interface Pose { anchor: [number, number, number]; yaw: number; tilt: number; zoom: number; captureFov?: number }
interface Probe { society: typeof amsterdamSociety; poses: Record<string, Pose>; tour: Pose[]; zoom: [Pose, Pose] }
const PROBES: Readonly<Record<string, Probe>> = {
  amsterdam: {
    society: amsterdamSociety,
    poses: {
      street: { anchor: [-20, 1.7, 0], yaw: 0, tilt: 0.05, zoom: 1, captureFov: 60 },
      mid: { anchor: [-150, 4, -38], yaw: -0.12, tilt: 0.2, zoom: 30 },
      tour: { anchor: [-150, 7, -38], yaw: -0.12, tilt: 0.28, zoom: 14.5 },
    },
    tour: [
      { anchor: [-262, 9, -66], yaw: -0.62, tilt: 0.3, zoom: 17 },
      { anchor: [-150, 7, -38], yaw: -0.12, tilt: 0.28, zoom: 14.5 },
      { anchor: [-48, 5, -4], yaw: 0.32, tilt: 0.27, zoom: 17.5 },
      { anchor: [60, 5, 40], yaw: 0.8, tilt: 0.3, zoom: 16 },
      { anchor: [-60, 5, -14], yaw: 0.35, tilt: 0.24, zoom: 22 },
    ],
    zoom: [{ anchor: [-60, 5, -14], yaw: 0.35, tilt: 0.3, zoom: 2 }, { anchor: [-40, 2, -4], yaw: 0.35, tilt: 0.16, zoom: 90 }],
  },
  // Map units east (x) and south (z) of the origin at the Schlossplatz: the Dom at (81, -22), the Rotes Rathaus at
  // (288, 3), the Marienkirche at (227, -109), the Fernsehturm at (317, -103), Alexanderplatz at (424, -154),
  // Monbijoupark at (-16, -207) and Auguststrasse at (-90, -390).
  berlin: {
    society: berlinSociety,
    poses: {
      street: { anchor: [-90, 1.7, -389], yaw: 0, tilt: 0.05, zoom: 1, captureFov: 60 },
      mid: { anchor: [200, 4, -80], yaw: -0.12, tilt: 0.2, zoom: 30 },
      tour: { anchor: [200, 7, -80], yaw: -0.12, tilt: 0.28, zoom: 14.5 },
    },
    tour: [
      { anchor: [20, 9, -10], yaw: -0.62, tilt: 0.3, zoom: 17 },
      { anchor: [120, 7, -40], yaw: -0.12, tilt: 0.28, zoom: 14.5 },
      { anchor: [240, 5, -60], yaw: 0.32, tilt: 0.27, zoom: 17.5 },
      { anchor: [400, 5, -150], yaw: 0.8, tilt: 0.3, zoom: 16 },
      { anchor: [-20, 5, -200], yaw: 0.35, tilt: 0.24, zoom: 22 },
    ],
    zoom: [{ anchor: [240, 5, -60], yaw: 0.35, tilt: 0.3, zoom: 2 }, { anchor: [260, 2, -50], yaw: 0.35, tilt: 0.16, zoom: 90 }],
  },
};
const probe = PROBES[process.env["PROBE_CITY"] ?? "amsterdam"]!;
const { poses, tour: tourPath } = probe;
const DAY = 13 * 60, EVENING = 21 * 60 + 15, NIGHT = 22 * 60 + 30;
const TIMES: Readonly<Record<string, number>> = { day: DAY, evening: EVENING, night: NIGHT };
// PROBE_QUICK=1 shortens every timed stretch tenfold, to check the probe itself.
const span = (ms: number): number => process.env["PROBE_QUICK"] ? ms / 10 : ms;
const dpr = Number(process.env["PROBE_DPR"] ?? 1);

export const arm = (): void => {
  const gaps: number[] = [], work = new Map<number, number>(), gpu = new Map<number, number>(), marks: Record<string, number> = {};
  let open = false, last = 0, gl: WebGL2RenderingContext | null = null;
  let timer: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null = null;
  const pending: [WebGLQuery, number][] = [];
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
  for (const name of ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced"] as const) {
    const draw = proto[name] as (...args: unknown[]) => void;
    Object.defineProperty(proto, name, { configurable: true, value(this: WebGL2RenderingContext, ...args: unknown[]) {
      marks["map"] ??= performance.now();
      draw.apply(this, args);
    } });
  }
  const poll = (): void => {
    if (!gl || !timer) return;
    while (pending.length) {
      const [query, time] = pending[0]!;
      if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) break;
      pending.shift();
      if (!gl.getParameter(timer.GPU_DISJOINT_EXT) && open) gpu.set(time, (gpu.get(time) ?? 0) + Number(gl.getQueryParameter(query, gl.QUERY_RESULT)) / 1e6);
      gl.deleteQuery(query);
    }
  };
  const native = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (callback: FrameRequestCallback) => native((time) => {
    const started = performance.now();
    let query: WebGLQuery | null = null;
    if (gl && timer && open && pending.length < 64) { query = gl.createQuery(); if (query) gl.beginQuery(timer.TIME_ELAPSED_EXT, query); }
    try { return callback(time); } finally {
      if (query && gl && timer) { gl.endQuery(timer.TIME_ELAPSED_EXT); pending.push([query, time]); }
      if (open) work.set(time, (work.get(time) ?? 0) + performance.now() - started);
    }
  });
  const tick = (now: number): void => {
    if (open && last) gaps.push(now - last);
    last = now;
    poll();
    native(tick);
  };
  native(tick);
  const check = (): void => {
    const pane = document.querySelector<HTMLElement>(".orbit-pane");
    if (pane?.dataset["worldLayer"] === "meshes") marks["meshes"] ??= performance.now();
    if (pane?.dataset["worldLayer"] === "meshes" && pane.dataset["mapTilesPending"] === "0") marks["settled"] ??= performance.now();
    if (!marks["settled"]) native(check);
  };
  native(check);
  Object.assign(window, {
    __probeBegin: () => { open = true; gaps.length = 0; work.clear(); gpu.clear(); last = 0; },
    __probeEnd: () => { open = false; return { gaps: [...gaps], work: [...work.values()], gpu: [...gpu.values()].filter((ms) => ms > 0.05), timer: !!timer }; },
    __probeMarks: () => ({ ...marks }),
  });
};

export async function openAmsterdam(page: Page, origin: string, pose: Pose, capture: boolean): Promise<void> {
  const project = probe.society();
  const view = { view: "3d", cityVersion: 2, canvasLayout: 2, focus: project.id, selected: project.rootGroupId || project.id,
    cityAnchor: pose.anchor, yaw: pose.yaw, tilt: pose.tilt, zoom: pose.zoom, orbitPan: { x: 0, y: 0 }, outline: false,
    inspectorOpen: false, cityTourSeen: true };
  await page.addInitScript(({ key, value }) => sessionStorage.setItem(key, value), { key: "noopolis.view.v2." + project.id, value: JSON.stringify(view) });
  await page.addInitScript(arm);
  const url = origin + "canvas/?project=" + project.id + "&quality=high" + (capture ? "&capture=landing" : "") + (process.env["PROBE_QUERY"] ?? "") + "#world";
  await openWithWorkspace(page, url, { ...emptyWorkspace(), active: project.id, societies: [project] });
  await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 180000 });
  await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached", timeout: 180000 });
}

export const setPose = (page: Page, pose: Pose): Promise<void> => page.evaluate((p) => {
  window.dispatchEvent(new CustomEvent("noopolis:camera-pose", { detail: { cityAnchor: p.anchor, yaw: p.yaw, tilt: p.tilt, zoom: p.zoom, captureFov: p.captureFov, orbitPan: { x: 0, y: 0 } } }));
}, pose);
export const settled = (page: Page): Promise<unknown> => page.waitForFunction(
  () => document.querySelector(".orbit-pane")?.getAttribute("data-map-tiles-pending") === "0", undefined, { timeout: 60000 });

async function shots(origin: string, out: string): Promise<void> {
  await mkdir(out, { recursive: true });
  const site = origin === "dist" ? await serveDist() : null;
  const browser = await launchChrome();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: dpr });
    await openAmsterdam(page, site ? site.origin : origin, poses["mid"]!, true);
    await page.addStyleTag({ content: ".topbar,.rail,.inspector,.outline-panel,.workspace-sidebar,.live-mount,.view-dock,.city-minimap,.map-dock,.gesture-hint,.stage-tools,.world-hud,.add-wrap,.orbit-nodes,.map-credit,.load-progress{visibility:hidden!important}" });
    const chosen: Record<string, Pose> = process.env["PROBE_POSES"] ? JSON.parse(process.env["PROBE_POSES"]) as Record<string, Pose> : poses;
    // PROBE_TIMES lists the times of day to shoot (day, evening, night), day and night by default.
    const times = (process.env["PROBE_TIMES"] ?? "day,night").split(",").map((name) => [name, TIMES[name] ?? DAY] as const);
    const looks = process.env["PROBE_LOOKS"]?.split(",") ?? [""];
    for (const [name, pose] of Object.entries(chosen)) for (const [time, minute] of times) {
      await setPose(page, pose);
      await settled(page);
      await page.evaluate((m) => window.dispatchEvent(new CustomEvent("noopolis:capture-frame", { detail: { fraction: 0, minute: m } })), minute);
      await settled(page);
      for (const look of looks) {
        if (look) await page.evaluate(([chosen, cel]) => {
          localStorage.setItem("noopolis.look", chosen!);
          localStorage.setItem("noopolis.cel", cel ? "1" : "0");
          window.dispatchEvent(new CustomEvent("noopolis-look"));
        }, look.split("+"));
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
        await page.locator(".orbit-pane").screenshot({ path: path.join(out, name + "-" + time + (look ? "-" + look : "") + ".png") });
      }
    }
  } finally { await browser.close(); await site?.close(); }
}

const pct = (values: number[], p: number): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return Math.round((sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1))] ?? 0) * 100) / 100;
};
const summary = (s: { gaps: number[]; work: number[]; gpu: number[] }) => ({
  frames: s.gaps.length,
  gapMedian: pct(s.gaps, 0.5), gapP95: pct(s.gaps, 0.95), gapMax: pct(s.gaps, 1),
  workMedian: pct(s.work, 0.5), workP95: pct(s.work, 0.95),
  gpuMedian: pct(s.gpu, 0.5), gpuP95: pct(s.gpu, 0.95), gpuFrames: s.gpu.length,
});
type Sample = { gaps: number[]; work: number[]; gpu: number[]; timer: boolean };

async function fly(page: Page, path: Pose[], ms: number): Promise<void> {
  await page.evaluate(({ path, ms }) => new Promise<void>((done) => {
    const start = performance.now();
    const step = (): void => {
      const t = Math.min(1, (performance.now() - start) / ms) * (path.length - 1);
      const i = Math.min(path.length - 2, Math.floor(t)), f = t - i, a = path[i]!, b = path[i + 1]!;
      const lerp = (x: number, y: number) => x + (y - x) * f;
      window.dispatchEvent(new CustomEvent("noopolis:camera-pose", { detail: {
        cityAnchor: [lerp(a.anchor[0], b.anchor[0]), lerp(a.anchor[1], b.anchor[1]), lerp(a.anchor[2], b.anchor[2])],
        yaw: lerp(a.yaw, b.yaw), tilt: lerp(a.tilt, b.tilt), zoom: Math.exp(lerp(Math.log(a.zoom), Math.log(b.zoom))), orbitPan: { x: 0, y: 0 } } }));
      if (performance.now() - start < ms) requestAnimationFrame(step); else done();
    };
    requestAnimationFrame(step);
  }), { path, ms });
}

export async function jumpTo(page: Page, minute: number): Promise<void> {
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

async function measure(page: Page, run: () => Promise<void>): Promise<ReturnType<typeof summary> & { timer: boolean }> {
  await page.evaluate(() => (window as unknown as { __probeBegin(): void }).__probeBegin());
  await run();
  const sample = await page.evaluate(() => (window as unknown as { __probeEnd(): Sample }).__probeEnd());
  return { ...summary(sample), timer: sample.timer };
}

async function frames(origin: string, out: string): Promise<void> {
  const site = origin === "dist" ? await serveDist() : null;
  const base = site ? site.origin : origin;
  const browser = await launchChrome();
  const bytes = { total: 0 };
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: dpr });
    page.on("response", (r) => { void r.body().then((b) => { bytes.total += b.length; }, () => {}); });
    const started = Date.now();
    await openAmsterdam(page, base, poses["tour"]!, false);
    await settled(page);
    const marks = await page.evaluate(() => (window as unknown as { __probeMarks(): Record<string, number> }).__probeMarks());
    const loadMs = Date.now() - started;
    const play = page.getByRole("button", { name: "Play live simulation" });
    const result: Record<string, unknown> = { marks, loadMs, bytes: 0 };
    for (const [name, minute] of [["day", DAY], ["night", NIGHT]] as const) {
      await jumpTo(page, minute);
      if (await play.count()) await play.click();
      await setPose(page, poses["mid"]!);
      await settled(page);
      result[name + "Rest"] = await measure(page, () => page.evaluate((ms) => new Promise((done) => setTimeout(done, ms)), span(8000)));
      result[name + "Tour"] = await measure(page, () => fly(page, tourPath, span(16000)));
      await setPose(page, poses["street"]!);
      await settled(page);
      result[name + "Street"] = await measure(page, () => page.evaluate((ms) => new Promise((done) => setTimeout(done, ms)), span(8000)));
      await setPose(page, probe.zoom[0]);
      await settled(page);
      result[name + "Zoom"] = await measure(page, () => fly(page, probe.zoom, span(3000)));
    }
    result["bytes"] = bytes.total;
    await writeFile(out, JSON.stringify(result, null, 2));
    console.log(JSON.stringify(result, null, 2));
  } finally { await browser.close(); await site?.close(); }
}

// Loads the city `count` times from a fresh page and reports each load's marks and their medians.
async function marks(origin: string, out: string, count: number): Promise<void> {
  const site = origin === "dist" ? await serveDist() : null;
  const browser = await launchChrome();
  const runs: Record<string, number>[] = [];
  try {
    for (let i = 0; i < count; i++) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: dpr });
      await openAmsterdam(page, site ? site.origin : origin, poses["tour"]!, false);
      await settled(page);
      runs.push(await page.evaluate(() => (window as unknown as { __probeMarks(): Record<string, number> }).__probeMarks()));
      await page.close();
    }
  } finally { await browser.close(); await site?.close(); }
  const median = (k: string): number => { const v = runs.map((r) => r[k]!).sort((a, b) => a - b); return v[Math.floor(v.length / 2)]!; };
  const result = { runs, median: Object.fromEntries(Object.keys(runs[0] ?? {}).map((k) => [k, median(k)])) };
  await writeFile(out, JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result.median));
}

const [mode, origin = "http://127.0.0.1:56630/", out = "probe-out", count = "7"] = process.argv.slice(2);
if (process.argv[1]?.endsWith("amsterdam-look-probe.ts")) {
  if (mode === "shots") await shots(origin, out);
  else if (mode === "frames") await frames(origin, out);
  else if (mode === "marks") await marks(origin, out, Number(count));
  else throw Error("Usage: amsterdam-look-probe.ts shots|frames|marks <origin> <out> [loads]");
}
