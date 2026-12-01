// Measures how the builder loads, headless: first paint, first contentful paint, the full chrome, the world's
// first draw and the live simulation, for the home page and two heavy projects, in the static build, the offline
// file or a running `pnpm start` server. With --frames <folder> it also saves a frame strip (one PNG per 100 ms).
//   node --conditions=noopolis-source scripts/measure-loading.ts static|offline|<pnpm start url --project id>
//     [--frames dir] [--runs n] [--network]
import { createReadStream, existsSync, statSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Browser, Page } from "playwright-core";
import { emptyWorkspace, validateSociety, type Society } from "@noopolis/model";
import { launchChrome } from "./chrome-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

const dist = fileURLToPath(new URL("../dist/", import.meta.url));
const viewport = { width: 1280, height: 800 };
const types: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".webp": "image/webp", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".txt": "text/plain" };

// A plain static file server over dist/, as the website serves the builder.
function serve(): Promise<{ server: Server; origin: string }> {
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://x");
    let file = path.join(dist, decodeURIComponent(url.pathname));
    if (!file.startsWith(dist)) return void response.writeHead(403).end();
    if (existsSync(file) && statSync(file).isDirectory()) file = path.join(file, "index.html");
    if (!existsSync(file)) return void response.writeHead(404).end();
    response.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" });
    createReadStream(file).pipe(response);
  });
  return new Promise((done) => server.listen(0, "127.0.0.1", () => {
    const address = server.address();
    done({ server, origin: "http://127.0.0.1:" + (typeof address === "object" && address ? address.port : 0) + "/" });
  }));
}

// Marks each loading milestone on performance.now(), watched on every animation frame from the first byte.
const watcher = (): void => {
  const marks: Record<string, number> = {};
  Object.assign(window, { __loadMarks: marks });
  const mark = (name: string): void => { if (!(name in marks)) marks[name] = performance.now(); };
  const shown = (selector: string): boolean => {
    const el = document.querySelector<HTMLElement>(selector);
    return !!el && el.getClientRects().length > 0;
  };
  for (const proto of [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype])
    for (const name of ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced"] as const) {
      const original = (proto as unknown as Record<string, (...args: unknown[]) => unknown>)[name];
      if (!original) continue;
      Object.defineProperty(proto, name, { configurable: true, value(this: unknown, ...args: unknown[]) {
        mark("world3d");
        return original.apply(this, args);
      } });
    }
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

interface Run { page: string; fp: number; fcp: number; chrome: number; preview: number; world3d: number; live: number; js: number }

// --network: a 10 Mbit/s link with 40 ms latency, so download size shows next to CPU time.
const network = process.argv.includes("--network");

async function measure(browser: Browser, url: string, label: string, workspace: Society | null, waitLive: boolean,
  frames?: string): Promise<Run> {
  const page: Page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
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
    if (workspace) await openWithWorkspace(page, url, { ...emptyWorkspace(), active: workspace.id, societies: [workspace] });
    else await page.goto(url);
    const done = waitLive ? ".orbit-pane[data-live-tick]" : ".topbar";
    await page.locator(done).first().waitFor({ timeout: 120000 });
    if (waitLive) await page.waitForFunction(() => "world3d" in ((window as unknown as { __loadMarks: object }).__loadMarks), null, { timeout: 60000 });
    await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    const result = await page.evaluate(() => {
      const paint = Object.fromEntries(performance.getEntriesByType("paint").map((e) => [e.name, e.startTime]));
      const js = performance.getEntriesByType("resource").filter((e) => e.name.endsWith(".js"))
        .reduce((sum, e) => sum + ((e as PerformanceResourceTiming).decodedBodySize || 0), 0);
      return { paint, marks: (window as unknown as { __loadMarks: Record<string, number> }).__loadMarks, js };
    });
    if (frames) {
      await mkdir(frames, { recursive: true });
      const first = shots[0]?.at ?? started;
      let next = 0;
      for (const shot of shots) {
        const at = shot.at - first;
        if (at < next) continue;
        await writeFile(path.join(frames, label + "-" + String(Math.round(at)).padStart(5, "0") + "ms.png"), Buffer.from(shot.data, "base64"));
        next = at + 100;
      }
    }
    const round = (n: number | undefined): number => Math.round(n ?? -1);
    return { page: label, fp: round(result.paint["first-paint"]), fcp: round(result.paint["first-contentful-paint"]),
      chrome: round(result.marks["chrome"]), preview: round(result.marks["layer-layout"]), world3d: round(result.marks["world3d"]),
      live: round(result.marks["live"]), js: result.js };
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
  const frames = option("--frames"), runs = Number(option("--runs") ?? 3);
  let server: Server | undefined, base: string;
  if (target === "static") ({ server, origin: base } = await serve());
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
  const folderMode = target !== "static" && target !== "offline";
  const browser = await launchChrome();
  try {
    const cases: [string, Society | null, string][] = [["home", null, ""]];
    if (folderMode) cases.push(["folder-project", null, "page=canvas&project=" + (option("--project") ?? "")]);
    else for (const slug of ["canal-metropolis", "g20-world"]) {
      const society = await project(slug);
      cases.push([slug, society, "page=canvas&project=" + society.id]);
    }
    const rows: Run[] = [];
    for (const [label, society, query] of cases) {
      const results: Run[] = [];
      for (let i = 0; i < runs; i++)
        results.push(await measure(browser, at(query), label, society, label !== "home", i === 0 && frames ? path.join(frames, label) : undefined));
      const keys = ["fp", "fcp", "chrome", "preview", "world3d", "live", "js"] as const;
      rows.push({ page: label, ...Object.fromEntries(keys.map((k) => [k, median(results.map((r) => r[k]))])) } as Run);
    }
    console.log(JSON.stringify({ target, runs, rows }, null, 1));
  } finally {
    await browser.close();
    server?.close();
  }
}

await main();
