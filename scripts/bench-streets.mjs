import { openPlaceFinder } from "./place-finder-driver.js";
import { chromium } from "playwright-core";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { canalMetropolis, canalWard } from "../src/canal-ward.js";
import { emptyWorkspace, STORAGE } from "../src/model.js";
import { configureWeather } from "../src/simulation.js";
import { trafficInstanceFloats } from "../src/traffic-render.js";
import { generatedCityWorld } from "../src/city-environment.js";

// Measure the morning rush in the offline build or the local development server.
const households = Number(process.env.NOOPOLIS_BENCH_HOUSEHOLDS || 50);
const project = process.env.NOOPOLIS_BENCH_LEGACY
  ? { ...canalWard(households), sceneRenderer: "metropolis" } : canalMetropolis(households);
// Move the same authored rush hour twelve hours later to measure all lamps
// and the same traffic load with the real Simfile clock after sunset.
const night = process.env.NOOPOLIS_BENCH_NIGHT === "1";
if (night) {
  const clock = generatedCityWorld(project, { clock: {} }).variables.local_minute;
  project.liveSession = { ...project.liveSession, startMinute: (clock.initial + 720) % 1440 };
  for (const resident of project.people) for (const trip of resident.trips || []) {
    const [hour, minute] = trip.departure.split(":");
    trip.departure = String((Number(hour) + 12) % 24).padStart(2, "0") + ":" + minute;
  }
}
const weather = process.env.NOOPOLIS_BENCH_WEATHER;
if (weather) configureWeather(project, { mode: "scripted", pattern: [weather], interval: 1 });
const closedRoad = process.env.NOOPOLIS_BENCH_CLOSE_ROAD;
const streetTool = process.env.NOOPOLIS_BENCH_STREET_TOOL;
const walkways = process.env.NOOPOLIS_BENCH_WALKWAYS === "1";
const hoverDistricts = process.env.NOOPOLIS_BENCH_DISTRICT_HOVER === "1";
if (streetTool && !["road", "walkway"].includes(streetTool)) throw Error("Choose road or walkway for the pointer test.");
if (closedRoad) project.liveSession = { ...project.liveSession, roadChanges: [{ tick: 1, section: closedRoad, closed: true }] };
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
  await page.addInitScript(({ key, workspace, floats }) => {
    localStorage.setItem(key, JSON.stringify(workspace));
    window.streetPaints = [];
    window.streetMotion = [];
    const gl = WebGLRenderingContext.prototype, original = gl.clear, update = gl.bufferSubData;
    const bind = gl.bindBuffer, allocate = gl.bufferData;
    const arrayBuffers = new WeakMap(), trafficBuffers = new WeakSet();
    let previous = new Float32Array();
    // Count only resident and vehicle transforms. Weather uploads also change
    // while a city plays, even when its streets are empty.
    gl.bindBuffer = function(target, buffer) {
      if (target === this.ARRAY_BUFFER) arrayBuffers.set(this, buffer);
      return bind.apply(this, arguments);
    };
    gl.bufferData = function(target, data, usage) {
      const buffer = arrayBuffers.get(this);
      if (target === this.ARRAY_BUFFER && buffer && usage === this.STREAM_DRAW) trafficBuffers.add(buffer);
      return allocate.apply(this, arguments);
    };
    gl.clear = function(...args) {
      if (this.canvas.id === "orbit") window.streetPaints.push(performance.now());
      return original.apply(this, args);
    };
    gl.bufferSubData = function(target, offset, data) {
      if (this.canvas.id === "orbit" && target === this.ARRAY_BUFFER && trafficBuffers.has(arrayBuffers.get(this))
        && data instanceof Float32Array && data.length >= floats) {
        let changed = previous.length !== data.length;
        for (let i = 0; !changed && i < data.length; i += floats) {
          for (let j = 0; j < 7; j++) if (data[i + j] !== previous[i + j]) { changed = true; break; }
        }
        if (changed) window.streetMotion.push(performance.now());
        if (previous.length !== data.length) previous = new Float32Array(data.length);
        previous.set(data);
      }
      return update.apply(this, arguments);
    };
  }, { key: STORAGE, floats: trafficInstanceFloats, workspace: { ...emptyWorkspace(), active: project.id, societies: [project] } });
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
  if (walkways) {
    const layer = page.getByRole("button", { name: "Show walkways", exact: true });
    await layer.click();
    if (await layer.getAttribute("aria-pressed") !== "true") throw Error("The walking layer must be visible during the benchmark.");
  }
  if (closedRoad && await page.locator(".orbit-pane").getAttribute("data-closed-roads") !== "1")
    throw Error("The benchmark street must be closed before measuring moving traffic.");
  // Departures include a walk inside the home. Begin the rush-hour measurement
  // once commuters are visible and their transforms are reaching the GPU.
  await page.waitForFunction(() => {
    const motion = window.streetMotion, pane = document.querySelector(".orbit-pane");
    return Number(pane?.dataset.liveAgents) > 0 && motion.length >= 4 &&
      performance.now() - motion.at(-1) < 50 && motion.at(-1) - motion.at(-4) < 80;
  });
  const metrics = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map(m => [m.name, m.value]));
  const sample = async (gesture, duration = 2600) => {
    const before = await metrics();
    const timing = await page.evaluate(({ gesture, duration }) => new Promise(resolve => {
      const space = document.querySelector(".orbit-space");
      const start = performance.now(), times = [];
      let peakAgents = 0, peakVehicles = 0, peakParked = 0, peakDriving = 0, peakWaiting = 0;
      const pane = space.closest(".orbit-pane");
      const rect = space.getBoundingClientRect();
      const titles = gesture === "district" ? [...space.querySelectorAll(".district-names button:not([hidden])")]
        .map(button => button.getBoundingClientRect()) : [];
      const highlighted = new Set();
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
        if (gesture === "district" && titles.length) {
          if (pane.dataset.highlightedDistrict) highlighted.add(pane.dataset.highlightedDistrict);
          const title = titles[Math.floor((now - start) / 220) % titles.length];
          space.dispatchEvent(new PointerEvent("pointermove", { pointerType: "mouse", bubbles: true,
            clientX: title.x + title.width * .5, clientY: title.y + title.height * .5 }));
        }
        if (gesture === "hover") {
          if (pane.dataset.highlightedSection) highlighted.add(pane.dataset.highlightedSection);
          const t = (now - start) / 240;
          space.dispatchEvent(new PointerEvent("pointermove", { pointerType: "mouse", bubbles: true,
            clientX: rect.x + rect.width * (.5 + .26 * Math.sin(t)),
            clientY: rect.y + rect.height * (.52 + .25 * Math.cos(t * .77)) }));
        }
        if (now - start < duration) { requestAnimationFrame(frame); return; }
        const gaps = times.slice(1).map((t, i) => t - times[i]).sort((a, b) => a - b);
        resolve({ elapsed: now - times[0], frames: gaps.length, paints: window.streetPaints.length, moves: window.streetMotion.length,
          p95: gaps[Math.floor(gaps.length * 0.95)], longFrames: gaps.filter(dt => dt > 25).length,
          peakAgents, peakVehicles, peakParked, peakDriving, peakWaiting, highlighted: highlighted.size });
      }
      requestAnimationFrame(frame);
    }), { gesture, duration });
    const after = await metrics();
    return { fps: +(timing.frames * 1000 / timing.elapsed).toFixed(1),
      paintsPerSecond: +(timing.paints * 1000 / timing.elapsed).toFixed(1), movingFramesPerSecond: +(timing.moves * 1000 / timing.elapsed).toFixed(1),
      p95FrameMs: +timing.p95.toFixed(1),
      longFrames: timing.longFrames, peakAgents: timing.peakAgents, peakVehicles: timing.peakVehicles,
      peakParked: timing.peakParked, peakDriving: timing.peakDriving, peakWaiting: timing.peakWaiting,
      ...(["hover", "district"].includes(gesture) && { highlighted: timing.highlighted }), layouts: after.LayoutCount - before.LayoutCount,
      mainThreadPercent: +((after.TaskDuration - before.TaskDuration) * 100000 / timing.elapsed).toFixed(1) };
  };
  const phase = await page.locator(".orbit-pane").getAttribute("data-day-phase");
  if (night && phase !== "night") throw Error("The night shift must start with the lamps on.");
  const playback = await sample();
  const camera = await sample("pan");
  const zoom = await sample("zoom", 1500);
  let hover;
  if (streetTool) {
    const tool = page.getByRole("button", { name: "Close " + streetTool, exact: true });
    await tool.click();
    hover = await sample("hover");
    await tool.click();
  }
  const districts = hoverDistricts && await sample("district");
  const followName = process.env.NOOPOLIS_BENCH_FOLLOW;
  let following;
  if (followName) {
    const pane = page.locator(".street-pane"), finder = await openPlaceFinder(pane);
    await finder.getByRole("combobox").fill(followName);
    await finder.getByRole("button", { name: "Follow " + followName, exact: true }).click();
    await pane.locator(".street-follow[aria-pressed=true]").waitFor();
    following = await sample();
  }
  await page.getByRole("button", { name: "Pause live simulation" }).click();
  const paused = await sample(false, 800);
  const gpu = await page.locator("#orbit").evaluate(c => {
    const gl = c.getContext("webgl"), ext = gl?.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "software";
  });
  console.log(JSON.stringify({ source: url.protocol === "file:" ? "offline" : "dev", agents: project.people.length, weather, closedRoad, ...(walkways && { walkways }), phase, viewport: [width, height], pixelRatio, slowdown, gpu, readyMsThroughTick3: ready, playback,
    camera, zoom, ...(hover && { streetTool, hover }), ...(districts && { districts }), ...(following && { followName, following }), paused, finalTick: await dock.getAttribute("data-live-tick"), errors }, null, 2));
  const smooth = [playback, camera, zoom, hover, districts, following].filter(Boolean).every(s => s.fps >= 58 && s.paintsPerSecond >= 58 && s.p95FrameMs <= 18.5)
    && playback.movingFramesPerSecond >= 58;
  if (errors.length || !smooth || paused.paintsPerSecond || [hover, districts].some(s => s && s.highlighted < 2)) process.exitCode = 1;
} finally {
  await browser.close();
}
