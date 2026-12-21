// Frame time and load time of the living bodies on two fixed camera paths: Amsterdam at rush hour in a mixed crowd of
// people, dogs, cats and robots, and the Brewed Awakening café close up. Runs against a dev server or a served build:
//   node --conditions=noopolis-source scripts/body-motion-bench.ts --origin=http://localhost:56640/ --out=<dir>
//   [--label=after] [--speed=60] [--seconds=12] [--runs=2] [--paths=amsterdam,cafe,berlin,buenos-aires] [--shots=1]
// `--origin=dist` serves the static build instead.
// Prints one JSON line per run: load (navigation to first drawn meshes), frame gaps (median, p95), main-thread work per
// frame (CPU) and, where the GL offers timer queries, the GPU time of the commands each frame issues.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Browser, Page } from "playwright-core";
import { bodyLooksSchema, type Society } from "@noopolis/model";
import { amsterdamSociety, berlinSociety, buenosAiresAlmagroSociety } from "../src/simulation/cities/index.ts";
import { registryDocument } from "../src/simulation/catalog/index.ts";
import { openWorldForCapture, type CaptureCamera } from "./capture-helpers.ts";
import { launchChrome } from "./chrome-driver.ts";
import { serveDist } from "./static-site-driver.ts";

const arg = (name: string, fallback: string): string =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;

// `wheel` turns the wheel that many notches over a point of the view (fractions of its width and height) before the sweep.
interface BenchPath {
  name: string; project: () => Society; time: string; camera: CaptureCamera; sweep: readonly [number, number];
  wheel?: readonly [x: number, y: number, notches: number];
}

const crowd = bodyLooksSchema.parse({ mix: [{ look: "people", share: .55 }, { look: "dogs", share: .14 }, { look: "robots", share: .16 },
  { look: "cats", share: .04 }, { look: "animals", share: .11 }] });
const paths: readonly BenchPath[] = [
  { name: "amsterdam", project: () => ({ ...amsterdamSociety(), bodyLooks: crowd }), time: "08:10",
    camera: { anchor: [0, 0, 0], yaw: .6, tilt: .42, zoom: 26 }, sweep: [90, 36] },
  { name: "cafe", project: () => registryDocument("society/scene-brewed-awakening") as Society, time: "08:50",
    camera: { floor: { place: "brewed-awakening", index: 2 }, zoom: 2.3, tilt: .62 }, sweep: [60, 20] },
  { name: "amsterdam-close", project: () => ({ ...amsterdamSociety(), bodyLooks: crowd }), time: "08:10",
    camera: { anchor: [0, 0, 0], yaw: .6, tilt: .42, zoom: 60 }, sweep: [40, 16] },
  { name: "berlin", project: () => ({ ...berlinSociety(), bodyLooks: crowd }), time: "08:10",
    camera: { anchor: [0, 0, 0], yaw: .6, tilt: .42, zoom: 26 }, sweep: [90, 36] },
  { name: "buenos-aires", project: () => ({ ...buenosAiresAlmagroSociety(), bodyLooks: crowd }), time: "08:10",
    camera: { anchor: [0, 0, 0], yaw: .6, tilt: .42, zoom: 26 }, sweep: [90, 36] },
  { name: "cafe-close", project: () => registryDocument("society/scene-brewed-awakening") as Society, time: "08:50",
    camera: { floor: { place: "brewed-awakening", index: 2 }, zoom: 2.3, tilt: .62 }, sweep: [12, 4], wheel: [.78, .66, 24] },
];

interface Sample { gaps: number[]; work: number[]; gpu: number[]; loaded: number; drawnAt: number[] }
declare global {
  interface Window { __bench: Sample & { open: boolean } }
}

// Frame gaps and the work inside each animation callback, from when the bench opens; the moment meshes first draw.
async function arm(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const state = { open: false, gaps: [] as number[], work: [] as number[], gpu: [] as number[], loaded: 0, drawnAt: [] as number[] };
    window.__bench = state;
    // The GPU time of each animation callback's commands, through the WebGL 2 timer query when the GL offers it.
    type Timer = { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number };
    let frameTime: number | undefined;
    let gl: WebGL2RenderingContext | null = null, timer: Timer | null = null;
    const pending: [WebGLQuery, number][] = [], byFrame = new Map<number, number>(), getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: Parameters<typeof getContext>) {
      const context = getContext.apply(this, args), kind: string = args[0];
      if (kind === "webgl2" && this.id === "orbit" && context instanceof WebGL2RenderingContext && !gl) {
        gl = context;
        // Count frames that actually render the world, once across all passes.
        const clear = context.clear.bind(context);
        context.clear = (mask) => {
          if (state.open && frameTime !== undefined && state.drawnAt.at(-1) !== frameTime) state.drawnAt.push(frameTime);
          clear(mask);
        };
        timer = gl.getExtension("EXT_disjoint_timer_query_webgl2") as Timer | null;
      }
      return context;
    } as typeof getContext;
    const harvest = (): void => {
      // Every callback of one frame adds to that frame's time; a frame is counted once its last query is in.
      while (gl && pending[0] && gl.getQueryParameter(pending[0][0], gl.QUERY_RESULT_AVAILABLE)) {
        const [query, time] = pending.shift()!, ns = Number(gl.getQueryParameter(query, gl.QUERY_RESULT));
        if (timer && !gl.getParameter(timer.GPU_DISJOINT_EXT)) byFrame.set(time, (byFrame.get(time) ?? 0) + ns / 1e6);
        gl.deleteQuery(query);
        if (pending[0]?.[1] !== time) {
          const ms = byFrame.get(time) ?? 0;
          byFrame.delete(time);
          // Frames that drew nothing (no GL work) are not frames of the scene.
          if (state.open && ms > .01) state.gpu.push(ms);
        }
      }
    };
    const native = window.requestAnimationFrame.bind(window), spent = new Map<number, number>();
    window.requestAnimationFrame = (callback) => native((time) => {
      const started = performance.now(), query = state.open && gl && timer ? gl.createQuery() : null;
      if (query && gl && timer) gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
      frameTime = time;
      callback(time);
      frameTime = undefined;
      if (query && gl && timer) { gl.endQuery(timer.TIME_ELAPSED_EXT); pending.push([query, time]); }
      harvest();
      if (state.open) spent.set(time, (spent.get(time) ?? 0) + performance.now() - started);
    });
    let last = 0;
    const tick = (now: number): void => {
      if (state.open && last) {
        state.gaps.push(now - last);
        const done = spent.get(last);
        if (done !== undefined) { state.work.push(done); spent.delete(last); }
      }
      last = now;
      if (!state.loaded && document.querySelector('.orbit-pane[data-world-layer="meshes"]')) state.loaded = performance.now();
      native(tick);
    };
    native(tick);
  });
}

const percentile = (values: readonly number[], p: number): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1))] ?? 0;
};
const round = (n: number): number => Math.round(n * 100) / 100;

async function run(browser: Browser, origin: string, bench: BenchPath, seconds: number, shot: string | null): Promise<Record<string, unknown>> {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  try {
    await arm(page);
    const project = bench.project();
    project.liveWeather = { mode: "scripted", pattern: ["sun"], interval: 60, chance: 0 };
    const speed = Number(arg("speed", "0"));
    if (speed) project.liveSession = { ...project.liveSession, speed };
    await openWorldForCapture(page, origin, project, { targetTime: bench.time, settleTicks: 2, waitRenderFrames: 40, camera: bench.camera, readyTimeoutMs: 180_000 });
    const box = await page.locator("#orbit").boundingBox();
    if (!box) throw new Error("no canvas");
    const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
    if (bench.wheel) {
      await page.mouse.move(box.x + box.width * bench.wheel[0], box.y + box.height * bench.wheel[1]);
      for (let i = 0; i < bench.wheel[2]; i++) {
        await page.mouse.wheel(0, -120);
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      }
    }
    await page.mouse.move(cx, cy);
    const tick = () => page.locator(".orbit-pane").getAttribute("data-live-tick").then(Number);
    const startTick = await tick();
    await page.evaluate(() => { const b = window.__bench; b.open = true; b.gaps.length = 0; b.work.length = 0; b.gpu.length = 0; });
    await page.mouse.down();
    const end = Date.now() + seconds * 1000;
    for (let step = 1; Date.now() < end; step++) {
      await page.mouse.move(cx + Math.sin(step / 14) * bench.sweep[0], cy + Math.cos(step / 10) * bench.sweep[1]);
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(done)));
    }
    await page.mouse.up();
    const sample = await page.evaluate((): Sample => { window.__bench.open = false; return window.__bench; });
    const ticks = await tick() - startTick;
    const gaps = sample.drawnAt.slice(1).map((t, i) => t - sample.drawnAt[i]!);
    const elapsed = gaps.reduce((total, ms) => total + ms, 0);
    if (shot) await page.screenshot({ path: shot, type: "png" });
    const looks = await page.locator(".orbit-pane").getAttribute("data-drawn-body-looks").catch(() => null);
    return { path: bench.name, loadMs: Math.round(sample.loaded), frames: sample.gaps.length,
      ticks, rendered: sample.drawnAt.length, renderFps: elapsed ? round(1000 * gaps.length / elapsed) : 0,
      renderGapP95: round(percentile(gaps, .95)), slowFrames: gaps.filter(ms => ms > 25).length,
      gapMedian: round(percentile(sample.gaps, .5)), gapP95: round(percentile(sample.gaps, .95)),
      workMedian: round(percentile(sample.work, .5)), workP95: round(percentile(sample.work, .95)),
      gpuFrames: sample.gpu.length, gpuMedian: round(percentile(sample.gpu, .5)), gpuP95: round(percentile(sample.gpu, .95)), looks };
  } finally {
    await page.close();
  }
}

async function main(): Promise<void> {
  const site = arg("origin", "") === "dist" ? await serveDist() : null;
  const origin = site?.origin ?? arg("origin", "http://localhost:56640/"), out = path.resolve(arg("out", "body-motion-bench")), label = arg("label", "run");
  const seconds = Number(arg("seconds", "12")), runs = Number(arg("runs", "2")), names = arg("paths", "amsterdam,cafe").split(",");
  await mkdir(out, { recursive: true });
  const browser = await launchChrome();
  const results: Record<string, unknown>[] = [];
  try {
    for (const bench of paths.filter((p) => names.includes(p.name))) for (let i = 0; i < runs; i++) {
      const shot = arg("shots", "1") === "1" && i === runs - 1 ? path.join(out, `${label}-${bench.name}.png`) : null;
      const result = { label, run: i, ...await run(browser, origin, bench, seconds, shot) };
      console.log(JSON.stringify(result));
      results.push(result);
    }
  } finally {
    await browser.close();
    await site?.close();
  }
  await writeFile(path.join(out, `${label}.json`), JSON.stringify(results, null, 1));
}

await main();
