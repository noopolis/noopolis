// Frame timing for the probes that watch the street view play (street-shots-probe.ts, tour-frames-probe.ts): the gap
// between drawn frames, the main-thread work in each animation frame, GPU time where the GPU offers timer queries, draw
// calls and triangles (all, and into other framebuffers such as the sun's shadow map), time spent compiling and linking
// shaders, bytes uploaded to the GPU, the JavaScript heap (a drop is a garbage collection), long tasks, and the camera
// shot and tour shot each frame belongs to. A sampled CPU profile tells what ran in each frame over 33 ms.
import type { CDPSession, Page } from "playwright-core";

export interface Frame {
  at: number; gap: number; work: number; gpu: number; draws: number; tris: number; offDraws: number; offTris: number;
  /** Milliseconds in shader compile and link calls, and in reading their status (which waits for them). */
  compile: number;
  /** Bytes handed to buffers and textures. */
  upload: number;
  /** The heap in megabytes after the frame, and how much it fell since the frame before. */
  heap: number; freed: number;
  /** Messages the page got from its workers since the frame before. */
  messages: number;
  shot: string; tour: string; tiles: number;
  /** Whether the tour's veil covered the view (`data-tour-veil="dark"`): the viewer saw nothing of the frame. */
  veil: boolean;
}
export interface LongTask { at: number; ms: number; tour: string }
/** A long animation frame as Chrome attributes it: its rendering time and the scripts that ran in it, longest first. */
export interface SlowFrame extends LongTask { render: number; scripts: string[] }
export interface ProbeSample { timer: boolean; frames: Frame[]; tasks: LongTask[]; slow: SlowFrame[] }

/** The page side: install before the page loads (`page.addInitScript(armFrames, light)`). `light` leaves WebGL alone
 *  (no draw, upload or GPU time counts): wrapping every WebGL call makes garbage that itself brings collections on. */
export const armFrames = (light = false): void => {
  type Rec = Omit<Frame, "gap">;
  const frames: Rec[] = [], byAt = new Map<number, Rec>(), gaps = new Map<number, number>(), tasks: LongTask[] = [], slow: SlowFrame[] = [];
  let open = false, last = 0, gl: WebGL2RenderingContext | null = null, offscreen = false, heapBefore = 0;
  let timer: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null = null;
  let current: Rec | null = null;
  // Work done between frames (a timer, a worker message) counts toward the next frame.
  const between = { compile: 0, upload: 0, messages: 0, draws: 0, tris: 0, offDraws: 0, offTris: 0 };
  const into = (): typeof between => current ?? between;
  const pending: [WebGLQuery, Rec][] = [];
  const pane = (): HTMLElement | null => document.querySelector<HTMLElement>(".orbit-pane");
  const getContext = HTMLCanvasElement.prototype.getContext;
  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", { configurable: true, value(this: HTMLCanvasElement, type: string, options?: unknown) {
    const context = (getContext as (this: HTMLCanvasElement, t: string, o?: unknown) => RenderingContext | null).call(this, type, options);
    if (type === "webgl2" && context && !gl && this.id === "orbit") {
      gl = context as WebGL2RenderingContext;
      if (!light) timer = gl.getExtension("EXT_disjoint_timer_query_webgl2") as typeof timer;
    }
    return context;
  } });
  const proto = WebGL2RenderingContext.prototype;
  const wrap = (name: keyof WebGL2RenderingContext, after: (self: WebGL2RenderingContext, args: unknown[], ms: number) => void): void => {
    if (light) return;
    const fn = proto[name] as (...args: unknown[]) => unknown;
    Object.defineProperty(proto, name, { configurable: true, value(this: WebGL2RenderingContext, ...args: unknown[]) {
      const start = performance.now(), result = fn.apply(this, args);
      if (this === gl) after(this, args, performance.now() - start);
      return result;
    } });
  };
  wrap("bindFramebuffer", (self, [target, fb]) => { if (target !== self.READ_FRAMEBUFFER) offscreen = fb !== null; });
  for (const name of ["compileShader", "linkProgram", "getProgramParameter", "getShaderParameter", "useProgram"] as const)
    wrap(name, (_, __, ms) => { into().compile += name === "useProgram" && ms < .5 ? 0 : ms; });
  const bytes = (v: unknown): number => (ArrayBuffer.isView(v) ? v.byteLength : v instanceof ArrayBuffer ? v.byteLength : typeof v === "number" ? v : 0);
  wrap("bufferData", (_, args) => { into().upload += bytes(args[1]); });
  wrap("bufferSubData", (_, args) => { into().upload += bytes(args[2]); });
  for (const name of ["texImage2D", "texSubImage2D", "texImage3D", "texSubImage3D", "compressedTexImage2D", "compressedTexSubImage2D"] as const)
    wrap(name, (_, args) => { into().upload += args.map(bytes).filter(n => n > 64).reduce((a, b) => Math.max(a, b), 0); });
  const count = (mode: number, n: number, instances: number): void => {
    const rec = into(), tris = (mode === 4 ? n / 3 : mode === 5 || mode === 6 ? Math.max(0, n - 2) : 0) * instances;
    rec.draws++; rec.tris += tris;
    if (offscreen) { rec.offDraws++; rec.offTris += tris; }
  };
  for (const name of ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced"] as const) {
    const instanced = name.endsWith("Instanced");
    wrap(name, (_, args) => count(args[0] as number, (name.startsWith("drawArrays") ? args[2] : args[1]) as number,
      instanced ? (args[name === "drawArraysInstanced" ? 3 : 4] as number) : 1));
  }
  const NativeWorker = window.Worker;
  window.Worker = class extends NativeWorker {
    constructor(url: string | URL, options?: WorkerOptions) {
      super(url, options);
      this.addEventListener("message", () => { into().messages++; });
    }
  };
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
  const tourOf = (): string => {
    const d = pane()?.dataset;
    return d?.["tourShot"] ?? (d?.["tourChapters"] ? "chapter-" + d["tourChapters"] + "-" + (d["tourChapter"] ?? "") : d?.["tour"] ?? "none");
  };
  const heap = (): number => ((performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0) / 1048576;
  // One record per drawn frame, made by whichever callback of the frame runs first.
  const recFor = (time: number): Rec => {
    let rec = byAt.get(time);
    if (rec) return rec;
    const d = pane()?.dataset;
    rec = { at: time, work: 0, gpu: 0, heap: 0, freed: 0, ...between, shot: d?.["cameraShot"] ?? "none", tour: tourOf(), tiles: Number(d?.["mapTilesPending"] ?? 0),
      veil: d?.["tourVeil"] === "dark" };
    Object.assign(between, { compile: 0, upload: 0, messages: 0, draws: 0, tris: 0, offDraws: 0, offTris: 0 });
    frames.push(rec);
    byAt.set(time, rec);
    return rec;
  };
  const native = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (callback: FrameRequestCallback) => native((time) => {
    const started = performance.now();
    let rec: Rec | null = null, query: WebGLQuery | null = null;
    if (open) {
      rec = recFor(time);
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
    if (open && last) {
      gaps.set(now, now - last);
      const rec = recFor(now), size = heap();
      rec.heap = size;
      rec.freed = Math.max(0, heapBefore - size);
      heapBefore = size;
    }
    last = now;
    poll();
    native(tick);
  };
  native(tick);
  new PerformanceObserver((list) => {
    if (open) for (const e of list.getEntries()) tasks.push({ at: Math.round(e.startTime), ms: Math.round(e.duration), tour: tourOf() });
  }).observe({ type: "longtask", buffered: false });
  interface Script { invoker: string; duration: number; sourceFunctionName: string; sourceURL: string; sourceCharPosition: number }
  new PerformanceObserver((list) => {
    if (!open) return;
    for (const e of list.getEntries() as unknown as { startTime: number; duration: number; renderStart: number; scripts: Script[] }[]) {
      if (e.duration <= 33) continue;
      const scripts = [...e.scripts].sort((a, b) => b.duration - a.duration).slice(0, 4)
        .map((x) => Math.round(x.duration) + "ms " + x.invoker.slice(0, 40) + " " + x.sourceFunctionName + "@" + x.sourceURL.split("/").pop() + ":" + x.sourceCharPosition);
      slow.push({ at: Math.round(e.startTime), ms: Math.round(e.duration), tour: tourOf(), render: Math.round(e.renderStart ? e.startTime + e.duration - e.renderStart : 0), scripts });
    }
  }).observe({ type: "long-animation-frame", buffered: false });
  Object.assign(window, {
    // Busy for a few milliseconds under a name the profile shows, so its samples can be set on the page's clock.
    __probeMark: function probeMarkBusy(): number { const start = performance.now(); while (performance.now() - start < 4); return start; },
    __probeBegin: () => { open = true; frames.length = 0; byAt.clear(); tasks.length = 0; slow.length = 0; gaps.clear(); last = 0; heapBefore = heap(); },
    __probeEnd: (): ProbeSample => {
      open = false;
      return { timer: !!timer, tasks: [...tasks], slow: [...slow], frames: frames.filter((f) => gaps.has(f.at)).map((f) => ({ ...f, gap: gaps.get(f.at)! })) };
    },
  });
};

const pct = (values: number[], p: number): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return Math.round((sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1))] ?? 0) * 10) / 10;
};
const sum = (values: number[]): number => Math.round(values.reduce((a, b) => a + b, 0));

/** The numbers of a stretch of frames. A frame "over 20" or "over 33" is a gap longer than that, in milliseconds. */
export function summary(frames: Frame[], tasks: LongTask[] = []) {
  const of = (k: keyof Omit<Frame, "shot" | "tour" | "at" | "veil">): number[] => frames.map((f) => f[k]);
  const gaps = of("gap");
  return { frames: frames.length, gapMedian: pct(gaps, .5), gapP95: pct(gaps, .95), gapP99: pct(gaps, .99), gapMax: pct(gaps, 1),
    over20: gaps.filter((g) => g > 20).length, over33: gaps.filter((g) => g > 33).length, longTasks: tasks.length,
    longestTask: tasks.reduce((m, t) => Math.max(m, t.ms), 0), workMedian: pct(of("work"), .5), workP95: pct(of("work"), .95),
    workMax: pct(of("work"), 1), gpuMedian: pct(of("gpu"), .5), gpuP95: pct(of("gpu"), .95), drawsMedian: pct(of("draws"), .5),
    trisMedianK: Math.round(pct(of("tris"), .5) / 1000), shadowDrawsMedian: pct(of("offDraws"), .5),
    compileMs: sum(of("compile")), uploadMB: Math.round(sum(of("upload")) / 1048576), gcFrames: frames.filter((f) => f.freed > 4).length,
    messages: sum(of("messages")) };
}

interface ProfileNode { id: number; callFrame: { functionName: string; url: string; lineNumber: number } }
export interface Profile { nodes: ProfileNode[]; samples: number[]; timeDeltas: number[]; startTime: number }
/** Self time by function, the top entries, in milliseconds over the whole stretch. */
export function hotspots(profile: Omit<Profile, "startTime">, top = 18): [string, number][] {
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
function sampleTimes(profile: Profile, mark: number): number[] | null {
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const times: number[] = [];
  let t = profile.startTime;
  for (const delta of profile.timeDeltas) times.push((t += delta) / 1000);
  const first = profile.samples.findIndex((id) => byId.get(id)?.callFrame.functionName === "probeMarkBusy");
  return first < 0 ? null : times.map((at) => at - times[first]! + mark);
}
/** What ran in each long frame: the frame's own numbers and the functions that took its time, by self time. */
export function longFrames(frames: Frame[], profile: Profile | null, mark: number, over = 33) {
  const times = profile ? sampleTimes(profile, mark) : null;
  return frames.filter((f) => f.gap > over).map((f) => {
    const { at, gap, work, gpu, draws, shot, tour, compile, upload, freed, messages, tiles } = f;
    let top: [string, number][] = [];
    if (profile && times) {
      const inside = profile.samples.map((id, i) => times[i]! > at - gap && times[i]! <= at ? id : -1).filter((id) => id >= 0);
      top = hotspots({ ...profile, samples: inside, timeDeltas: inside.map(() => 250) }, 8).filter(([, ms]) => ms > 0);
    }
    return { at: Math.round(at), gap: Math.round(gap), work: Math.round(work), gpu: Math.round(gpu * 10) / 10, draws, shot, tour,
      compile: Math.round(compile), uploadKB: Math.round(upload / 1024), freedMB: Math.round(freed), messages, tiles, top };
  });
}

/** Samples a stretch: `run` plays it. PROBE_PROFILE=0 samples no profile, which itself adds main-thread time. */
export async function measure(page: Page, cdp: CDPSession, run: () => Promise<void>, profile = process.env["PROBE_PROFILE"] !== "0") {
  if (profile) { await cdp.send("Profiler.setSamplingInterval", { interval: 250 }); await cdp.send("Profiler.start"); }
  const mark = profile ? await page.evaluate(() => (window as unknown as { __probeMark(): number }).__probeMark()) : 0;
  await page.evaluate(() => (window as unknown as { __probeBegin(): void }).__probeBegin());
  await run();
  const sample = await page.evaluate(() => (window as unknown as { __probeEnd(): ProbeSample }).__probeEnd());
  const stopped = profile ? ((await cdp.send("Profiler.stop")) as { profile: Profile }).profile : null;
  return { sample, cpu: stopped ? hotspots(stopped) : [], long: longFrames(sample.frames, stopped, mark), profile: stopped, mark };
}
