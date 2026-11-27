import { chromium } from "playwright-core";
import { pathToFileURL } from "node:url";
import { cpus } from "node:os";
import path from "node:path";
import { canalMetropolis } from "../src/canal-ward.js";
import { emptyWorkspace, STORAGE } from "../src/model.js";

// Offline morning rush only. Start with one household before a 50-household run.
const households = Number(process.argv[2] || 1);
if (households !== 1 && households !== 50) throw Error("Choose the one-household pilot or the 50-household city.");
const project = canalMetropolis(households);
const pageUrl = pathToFileURL(path.resolve(process.argv[3] || "dist/offline.html"));
pageUrl.searchParams.set("page", "canvas");
pageUrl.searchParams.set("project", project.id);
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 760, height: 460 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.context().setOffline(true);
  await page.addInitScript(({ key, project, workspace }) => {
    localStorage.setItem(key, JSON.stringify({ ...workspace, active: project.id, societies: [project] }));
    const get = HTMLCanvasElement.prototype.getContext, put = CanvasRenderingContext2D.prototype.putImageData;
    HTMLCanvasElement.prototype.getContext = function(type, ...args) {
      return /webgl/.test(type) ? null : get.call(this, type, ...args);
    };
    window.streetPaints = 0;
    CanvasRenderingContext2D.prototype.putImageData = function(...args) {
      if (this.canvas.id === "orbit") window.streetPaints++;
      return put.apply(this, args);
    };
  }, { key: STORAGE, project, workspace: emptyWorkspace() });
  await page.goto(pageUrl.href);
  await page.waitForFunction(() => Number(document.querySelector(".live-dock")?.dataset.liveTick) >= 3);
  // Read the city canvas itself twice per motion sample, outside the frame loop.
  await page.evaluate(() => {
    const canvas = document.querySelector("#orbit");
    const read = () => new Uint32Array(canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data.buffer);
    let initial;
    window.startPixelCheck = () => { initial = read(); };
    window.changedPixels = () => {
      const current = read();
      let changed = 0;
      for (let i = 0; i < current.length; i++) if (initial[i] !== current[i]) changed++;
      return changed;
    };
  });
  const session = await page.context().newCDPSession(page);
  await session.send("Performance.enable");
  const metrics = async () => Object.fromEntries((await session.send("Performance.getMetrics")).metrics.map(m => [m.name, m.value]));
  const results = {};
  for (const camera of ["stationary", "pan"]) {
    await page.evaluate(() => window.startPixelCheck());
    const before = await metrics();
    const sample = await page.evaluate(camera => new Promise(resolve => {
      const space = document.querySelector(".orbit-space"), pane = space.closest(".orbit-pane");
      const start = performance.now(), frames = [];
      const firstTick = Number(pane.dataset.liveTick);
      const landmark = [...pane.querySelectorAll("button[data-orbit-id]")].find(el => !el.hidden && el.style.transform);
      const originalPosition = landmark?.style.transform;
      let firstPaint, cameraMoved = false, agents = 0, vehicles = 0;
      function frame(now) {
        firstPaint ??= window.streetPaints;
        cameraMoved ||= landmark?.style.transform !== originalPosition;
        frames.push(now);
        agents = Math.max(agents, Number(pane.dataset.liveAgents || 0));
        vehicles = Math.max(vehicles, Number(pane.dataset.liveVehicles || 0));
        if (now - start < 1600) {
          if (camera === "pan") space.dispatchEvent(new KeyboardEvent("keydown", {
            key: frames.length % 6 < 3 ? "ArrowLeft" : "ArrowRight", bubbles: true, cancelable: true,
          }));
          requestAnimationFrame(frame);
          return;
        }
        const ms = now - frames[0];
        const intervals = frames.slice(1).map((f, i) => f - frames[i]).sort((a, b) => a - b);
        resolve({ ms, fps: (frames.length - 1) * 1000 / ms, paints: (window.streetPaints - firstPaint) * 1000 / ms,
          p95: intervals[Math.floor(intervals.length * .95)], cameraMoved, agents, vehicles,
          firstTick, lastTick: Number(pane.dataset.liveTick) });
      }
      requestAnimationFrame(frame);
    }), camera);
    const after = await metrics();
    const { ms, ...values } = sample;
    results[camera] = Object.fromEntries(Object.entries({ ...values,
      changedPixels: await page.evaluate(() => window.changedPixels()),
      mainThreadPercent: (after.TaskDuration - before.TaskDuration) * 100000 / ms,
    }).map(([key, value]) => [key, typeof value === "number" ? Math.round(value * 10) / 10 : value]));
  }
  await page.getByRole("button", { name: "Pause live simulation" }).click();
  const pausedChanges = await page.evaluate(async () => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    window.startPixelCheck();
    await new Promise(resolve => setTimeout(resolve, 300));
    return window.changedPixels();
  });
  const canvas = await page.locator("#orbit").evaluate(el => [el.width, el.height]);
  console.log(JSON.stringify({ cpu: cpus()[0].model, browser: browser.version(), residents: project.people.length,
    viewport: [760, 460], canvas, ...results, pausedChanges, errors }, null, 2));
  if (errors.length || pausedChanges || !results.stationary.changedPixels || !results.pan.changedPixels ||
      !results.stationary.paints || !results.pan.paints || results.stationary.cameraMoved || !results.pan.cameraMoved)
    process.exitCode = 1;
} finally {
  await browser.close();
}
