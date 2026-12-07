// Measures how the builder loads, headless: first paint, first contentful paint, the full chrome, the world's
// first draw, the meshes and the live simulation, the longest main-thread task after the chrome and the layout
// shift after it, for the home page and three heavy projects, in the static build, the offline file or a running
// `pnpm start` server or a Vite dev server (any registry society with --only <slug>). With --frames <folder> it also saves a frame strip (one PNG per --every ms, 100 by
// default). --second measures a second visit in the same browser profile. NOOPOLIS_CPU_THROTTLE=4 slows the CPU.
//   node --conditions=noopolis-source scripts/measure-loading.ts static|offline|<dev url>|<pnpm start url --project id>
//     [--frames dir] [--every ms] [--runs n] [--network] [--second] [--only slug]
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Browser, Page } from "playwright-core";
import { emptyWorkspace, validateSociety, type Society } from "@noopolis/model";
import { launchChrome } from "./chrome-driver.ts";
import { serveDist, type StaticSite } from "./static-site-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

const viewport = { width: 1280, height: 800 };

// Marks each loading milestone on performance.now(), watched on every animation frame from the first byte.
const watcher = (): void => {
  const marks: Record<string, number> = {};
  Object.assign(window, { __loadMarks: marks });
  const mark = (name: string): void => { if (!(name in marks)) marks[name] = performance.now(); };
  const shown = (selector: string): boolean =>
    Array.from(document.querySelectorAll<HTMLElement>(selector)).some((el) => el.getClientRects().length > 0);
  for (const proto of [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype])
    for (const name of ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced"] as const) {
      const original = (proto as unknown as Record<string, (...args: unknown[]) => unknown>)[name];
      if (!original) continue;
      Object.defineProperty(proto, name, { configurable: true, value(this: unknown, ...args: unknown[]) {
        mark("world3d");
        return original.apply(this, args);
      } });
    }
  // Long tasks and layout shifts once the chrome is up: what the user feels while the world streams in.
  const longTasks: number[] = [];
  let shift = 0;
  Object.assign(window, { __longTasks: longTasks, __shift: () => shift });
  try {
    new PerformanceObserver((list) => {
      if (!("chrome" in marks)) return;
      for (const entry of list.getEntries()) longTasks.push(entry.duration);
    }).observe({ type: "longtask", buffered: false });
    new PerformanceObserver((list) => {
      if (!("chrome" in marks)) return;
      for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[])
        if (!entry.hadRecentInput) shift += entry.value;
    }).observe({ type: "layout-shift", buffered: false });
  } catch { /* older browsers report neither */ }
  const check = (): void => {
    if (shown(".topbar") && (shown(".rail") || shown(".workspace-sidebar")) && shown(".work-area")) mark("chrome");
    if (shown(".live-dock")) mark("dock");
    const pane = document.querySelector<HTMLElement>(".orbit-pane");
    if (pane?.dataset["worldLayer"]) mark("layer-" + pane.dataset["worldLayer"]);
    if (pane?.dataset["liveTick"] !== undefined) mark("live");
    requestAnimationFrame(check);
  };
  requestAnimationFrame(check);
};

interface Run { page: string; fp: number; fcp: number; chrome: number; preview: number; world3d: number; meshes: number; live: number;
  longest: number; blocked: number; cls: number; js: number }

// --network: a 10 Mbit/s link with 40 ms latency, so download size shows next to CPU time.
const network = process.argv.includes("--network");

const second = process.argv.includes("--second");

async function measure(browser: Browser, url: string, label: string, workspace: Society | null, waitLive: boolean,
  frames?: string, every = 100): Promise<Run> {
  const page: Page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  if (second) {
    // The first visit fills the HTTP and any page caches; the second one is measured.
    if (workspace) await openWithWorkspace(page, url, { ...emptyWorkspace(), active: workspace.id, societies: [workspace] });
    else await page.goto(url);
    await page.locator(waitLive ? ".orbit-pane[data-live-tick]" : ".topbar").first().waitFor({ timeout: 120000 });
    await page.goto("about:blank");
  }
  const shots: { at: number; data: string }[] = [];
  try {
    await page.addInitScript(watcher);
    let started = 0;
    const cdp = await page.context().newCDPSession(page);
    if (network) await cdp.send("Network.emulateNetworkConditions",
      { offline: false, latency: 40, downloadThroughput: 10e6 / 8, uploadThroughput: 5e6 / 8 });
    if (frames) {
      cdp.on("Page.screencastFrame", ({ data, sessionId, metadata }) => {
        shots.push({ at: (metadata.timestamp ?? 0) * 1000, data });
        void cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
      });
      await cdp.send("Page.startScreencast", { format: "png", everyNthFrame: 1 });
    }
    started = Date.now();
    if (workspace && !second) await openWithWorkspace(page, url, { ...emptyWorkspace(), active: workspace.id, societies: [workspace] });
    else await page.goto(url);
    const done = waitLive ? ".orbit-pane[data-live-tick]" : ".topbar";
    await page.locator(done).first().waitFor({ timeout: 120000 });
    if (waitLive) await page.waitForFunction(() => "world3d" in ((window as unknown as { __loadMarks: object }).__loadMarks), null, { timeout: 60000 });
    await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    const result = await page.evaluate(() => {
      const paint = Object.fromEntries(performance.getEntriesByType("paint").map((e) => [e.name, e.startTime]));
      const js = performance.getEntriesByType("resource").filter((e) => e.name.endsWith(".js"))
        .reduce((sum, e) => sum + ((e as PerformanceResourceTiming).decodedBodySize || 0), 0);
      const seen = window as unknown as { __loadMarks: Record<string, number>; __longTasks: number[]; __shift(): number };
      return { paint, marks: seen.__loadMarks, js, long: seen.__longTasks, cls: seen.__shift() };
    });
    if (frames) {
      await mkdir(frames, { recursive: true });
      const first = shots[0]?.at ?? started;
      let next = 0;
      for (const shot of shots) {
        const at = shot.at - first;
        if (at < next) continue;
        await writeFile(path.join(frames, label + "-" + String(Math.round(at)).padStart(5, "0") + "ms.png"), Buffer.from(shot.data, "base64"));
        next = at + every;
      }
    }
    const round = (n: number | undefined): number => Math.round(n ?? -1);
    return { page: label, fp: round(result.paint["first-paint"]), fcp: round(result.paint["first-contentful-paint"]),
      chrome: round(result.marks["chrome"]), preview: round(result.marks["layer-layout"]), world3d: round(result.marks["world3d"]),
      meshes: round(result.marks["layer-meshes"]), live: round(result.marks["live"]), longest: round(Math.max(0, ...result.long)),
      blocked: round(result.long.reduce((sum, d) => sum + Math.max(0, d - 50), 0)), cls: Math.round(result.cls * 1000) / 1000, js: result.js };
  } finally {
    await page.close();
  }
}

async function project(slug: string): Promise<Society> {
  const { registryDocument } = await import("../src/simulation/catalog/index.ts");
  return validateSociety(registryDocument("society/" + slug));
}

const median = (values: number[]): number => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? -1;

async function main(): Promise<void> {
  const [target = "static", ...rest] = process.argv.slice(2);
  const option = (name: string): string | undefined => { const i = rest.indexOf(name); return i < 0 ? undefined : rest[i + 1]; };
  const frames = option("--frames"), runs = Number(option("--runs") ?? 3), every = Number(option("--every") ?? 100);
  const only = option("--only");
  let site: StaticSite | undefined, base: string;
  if (target === "static") base = (site = await serveDist()).origin;
  else if (target === "offline") base = new URL("../dist/offline.html", import.meta.url).href;
  else base = target;
  const at = (query: string): string => {
    if (!query) return base;
    const url = new URL(base);
    for (const [key, value] of new URLSearchParams(query)) {
      // Served pages route by path (/canvas/), the offline file by its page parameter.
      if (key === "page" && url.protocol !== "file:") url.pathname = url.pathname.replace(/[^/]*$/, "") + value + "/";
      else url.searchParams.set(key, value);
    }
    url.hash = "world";
    return url.href;
  };
  // A served URL with --project is a `pnpm start` folder; without it (a Vite dev server) the projects are seeded.
  const folderMode = target !== "static" && target !== "offline" && option("--project") !== undefined;
  const browser = await launchChrome();
  try {
    const cases: [string, Society | null, string][] = [["home", null, ""]];
    if (folderMode) cases.push(["folder-project", null, "page=canvas&project=" + (option("--project") ?? "")]);
    else for (const slug of only && only !== "home" ? [only] : ["amsterdam-jordaan", "g20-world", "roman-empire"]) {
      const society = await project(slug);
      cases.push([slug, society, "page=canvas&project=" + society.id]);
    }
    const rows: Run[] = [];
    for (const [label, society, query] of cases) {
      if (only && only !== label) continue;
      const results: Run[] = [];
      for (let i = 0; i < runs; i++)
        results.push(await measure(browser, at(query), label, society, label !== "home", i === 0 && frames ? path.join(frames, label) : undefined, every));
      const keys = ["fp", "fcp", "chrome", "preview", "world3d", "meshes", "live", "longest", "blocked", "cls", "js"] as const;
      rows.push({ page: label, ...Object.fromEntries(keys.map((k) => [k, median(results.map((r) => r[k]))])) } as Run);
    }
    console.log(JSON.stringify({ target, runs, second, rows }));
    for (const row of rows) console.log(Object.values(row).join("\t"));
  } finally {
    await browser.close();
    await site?.close();
  }
}

await main();
