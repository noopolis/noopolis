import { chromium } from "playwright-core";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { canalMetropolis, canalWard } from "../src/canal-ward.js";
import { emptyWorkspace, STORAGE } from "../src/model.js";
import { configureWeather } from "../src/simulation.js";

// Measure the morning rush in the offline build or the local development server.
const households = Number(process.env.NOOPOLIS_BENCH_HOUSEHOLDS || 50);
const project = process.env.NOOPOLIS_BENCH_LEGACY
  ? { ...canalWard(households), sceneRenderer: "metropolis" } : canalMetropolis(households);
const weather = process.env.NOOPOLIS_BENCH_WEATHER;
if (weather) configureWeather(project, { mode: "scripted", pattern: [weather], interval: 1 });
const source = process.argv[2] || "dist/offline.html";
const url = /^https?:/.test(source) ? new URL(source) : pathToFileURL(path.resolve(source));
if (url.protocol === "file:") url.searchParams.set("page", "canvas");
else if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) throw Error("Choose a local development server.");
url.searchParams.set("project", project.id);
const width = Number(process.env.NOOPOLIS_BENCH_WIDTH || 1280);
const height = Number(process.env.NOOPOLIS_BENCH_HEIGHT || 800);
const pixelRatio = Number(process.env.NOOPOLIS_BENCH_DPR || 1);
const slowdown = Number(process.env.NOOPOLIS_BENCH_CPU || 1);
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: pixelRatio });
  if (url.protocol === "file:") await page.context().setOffline(true);
  else await page.route("**/*", route => new URL(route.request().url()).origin === url.origin ? route.continue() : route.abort());
  const errors = [];
  page.on("pageerror", e => errors.push(e.stack || e.message));
  await page.addInitScript(({ key, workspace }) => {
    localStorage.setItem(key, JSON.stringify(workspace));
    window.streetPaints = [];
    window.streetMotion = [];
    const gl = WebGLRenderingContext.prototype, original = gl.clear, update = gl.bufferSubData;
    let previous = new Float32Array();
    gl.clear = function(...args) {
      if (this.canvas.id === "orbit") window.streetPaints.push(performance.now());
      return original.apply(this, args);
    };
    gl.bufferSubData = function(target, offset, data) {
      if (this.canvas.id === "orbit" && data instanceof Float32Array && data.length >= 10) {
        let changed = previous.length !== data.length;
        for (let i = 0; !changed && i < data.length; i += 10) {
          for (let j = 0; j < 7; j++) if (data[i + j] !== previous[i + j]) { changed = true; break; }
        }
        if (changed) window.streetMotion.push(performance.now());
        if (previous.length !== data.length) previous = new Float32Array(data.length);
        previous.set(data);
      }
      return update.apply(this, arguments);
    };
  }, { key: STORAGE, workspace: { ...emptyWorkspace(), active: project.id, societies: [project] } });
  const cdp = await page.context().newCDPSession(page);
  if (slowdown > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: slowdown });
  await cdp.send("Performance.enable");
  const start = Date.now();
  await page.goto(url.href);
  const dock = page.locator(".live-dock");
  await page.waitForFunction(() => {
    const error = document.querySelector(".live-strip")?.textContent.includes("Session issue");
    if (error) throw Error(document.querySelector(".live-strip").textContent);
    return Number(document.querySelector(".live-dock")?.dataset.liveTick) >= 3;
  });
  const ready = Date.now() - start;
  const metrics = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map(m => [m.name, m.value]));
  const sample = async (gesture, duration = 2600) => {
    const before = await metrics();
    const timing = await page.evaluate(({ gesture, duration }) => new Promise(resolve => {
      const space = document.querySelector(".orbit-space");
      const start = performance.now(), times = [];
      let peakAgents = 0, peakVehicles = 0, peakParked = 0, peakDriving = 0, peakWaiting = 0;
      const pane = space.closest(".orbit-pane");
      const rect = space.getBoundingClientRect();
      window.streetPaints.length = 0;
      window.streetMotion.length = 0;
      function frame(now) {
        times.push(now);
        peakAgents = Math.max(peakAgents, Number(pane.dataset.liveAgents || 0));
        peakVehicles = Math.max(peakVehicles, Number(pane.dataset.liveVehicles || 0));
        peakParked = Math.max(peakParked, Number(pane.dataset.liveCarsParked || 0));
        peakDriving = Math.max(peakDriving, Number(pane.dataset.liveCarsDriving || 0));
        peakWaiting = Math.max(peakWaiting, Number(pane.dataset.liveCarsWaiting || 0));
        if (gesture === "pan") space.dispatchEvent(new KeyboardEvent("keydown", {
          key: times.length % 6 < 3 ? "ArrowLeft" : "ArrowRight", bubbles: true, cancelable: true,
        }));
        if (gesture === "zoom") space.dispatchEvent(new WheelEvent("wheel", { deltaY: times.length % 16 < 8 ? -16 : 16,
          clientX: rect.x + rect.width * .5, clientY: rect.y + rect.height * .5, bubbles: true, cancelable: true }));
        if (now - start < duration) { requestAnimationFrame(frame); return; }
        const gaps = times.slice(1).map((t, i) => t - times[i]).sort((a, b) => a - b);
        // An arrival can leave every visible body stationary during part of the sample.
        // Measure one sustained second of genuine movement as well as the whole interval.
        const motion = window.streetMotion;
        let left = 0, movingSecond = 0;
        for (let right = 0; right < motion.length; right++) {
          while (motion[right] - motion[left] >= 1000) left++;
          movingSecond = Math.max(movingSecond, right - left + 1);
        }
        resolve({ elapsed: now - times[0], frames: gaps.length, paints: window.streetPaints.length, moves: motion.length, movingSecond,
          p95: gaps[Math.floor(gaps.length * 0.95)], longFrames: gaps.filter(dt => dt > 25).length,
          peakAgents, peakVehicles, peakParked, peakDriving, peakWaiting });
      }
      requestAnimationFrame(frame);
    }), { gesture, duration });
    const after = await metrics();
    return { fps: +(timing.frames * 1000 / timing.elapsed).toFixed(1),
      paintsPerSecond: +(timing.paints * 1000 / timing.elapsed).toFixed(1), movingFramesPerSecond: +(timing.moves * 1000 / timing.elapsed).toFixed(1),
      mostMovingFramesInOneSecond: timing.movingSecond,
      p95FrameMs: +timing.p95.toFixed(1),
      longFrames: timing.longFrames, peakAgents: timing.peakAgents, peakVehicles: timing.peakVehicles,
      peakParked: timing.peakParked, peakDriving: timing.peakDriving, peakWaiting: timing.peakWaiting,
      layouts: after.LayoutCount - before.LayoutCount,
      mainThreadPercent: +((after.TaskDuration - before.TaskDuration) * 100000 / timing.elapsed).toFixed(1) };
  };
  const playback = await sample();
  const camera = await sample("pan");
  const zoom = await sample("zoom", 1500);
  await page.getByRole("button", { name: "Pause live simulation" }).click();
  const paused = await sample(false, 800);
  const gpu = await page.locator("#orbit").evaluate(c => {
    const gl = c.getContext("webgl"), ext = gl?.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "software";
  });
  console.log(JSON.stringify({ source: url.protocol === "file:" ? "offline" : "dev", agents: project.people.length, weather, viewport: [width, height], pixelRatio, slowdown, gpu, readyMsThroughTick3: ready, playback,
    camera, zoom, paused, finalTick: await dock.getAttribute("data-live-tick"), errors }, null, 2));
  const smooth = [playback, camera, zoom].every(s => s.fps >= 58 && s.paintsPerSecond >= 58 && s.p95FrameMs <= 18.5)
    && playback.mostMovingFramesInOneSecond >= 58;
  if (errors.length || !smooth || paused.paintsPerSecond) process.exitCode = 1;
} finally {
  await browser.close();
}
