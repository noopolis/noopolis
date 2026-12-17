// Guards how soon the real-map Amsterdam opens in the static site: its first map drawn and its first live tick within a
// budget of runs of the reference workload timed in the same page (workload-driver.ts), so the budget means the same
// on a fast Mac and a slow runner; and a second visit, whose session comes from the worker's cache before the worker
// has planned the floors, reaches its first live tick with no long task. Measured on an M-series Mac shared with other
// builds (docs/loading.md, seventh pass): the map at 25 to 50 runs and the first tick at 55 to 75. Before it, the map
// came at up to 67 runs when the worker laid the world out behind the session compile (session-compile.test.ts pins
// that cause), and a second visit's first frame planned and furnished floors in one task of 100 to 150 ms.
import assert from "node:assert/strict";
import { test } from "vitest";
import { emptyWorkspace } from "@noopolis/model";
import { amsterdamSociety } from "../src/simulation/cities/index.ts";
import { driver, launchChrome } from "./chrome-driver.ts";
import { serveDist } from "./static-site-driver.ts";
import { budgetTimeout, mainThreadStalls, referenceWorkload, sessionKept } from "./workload-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

const mapBudget = 55, liveBudget = 110;

// Marks the first WebGL draw and the first live tick on performance.now(), and lists the long tasks.
const watch = (): void => {
  const marks: Record<string, number> = {}, tasks: [number, number][] = [];
  Object.assign(window, { __marks: marks, __longTasks: tasks });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) tasks.push([Math.round(entry.startTime), Math.round(entry.duration)]);
  }).observe({ type: "longtask", buffered: true });
  const proto = WebGL2RenderingContext.prototype;
  for (const name of ["drawArrays", "drawElements"] as const) {
    const draw = proto[name] as (...args: unknown[]) => void;
    Object.defineProperty(proto, name, { configurable: true, value(this: WebGL2RenderingContext, ...args: unknown[]) {
      marks["map"] ??= performance.now();
      draw.apply(this, args);
    } });
  }
  const check = (): void => {
    if (document.querySelector(".orbit-pane[data-live-tick]")) marks["live"] ??= performance.now();
    else requestAnimationFrame(check);
  };
  requestAnimationFrame(check);
};

test("Amsterdam draws its map and plays within budget, and a second visit plays with no long task", { skip: !driver, timeout: 60000 }, async (t) => {
  const browser = await launchChrome(), site = await serveDist();
  t.onTestFinished(async () => { await browser.close(); await site.close(); });
  const project = amsterdamSociety();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(watch);
  const url = site.origin + "canvas/?project=" + project.id + "#world";
  const read = () => page.evaluate(() => {
    const seen = window as unknown as { __marks: Record<string, number>; __longTasks: [number, number][] };
    return { marks: seen.__marks, tasks: seen.__longTasks };
  });

  const reference = await page.evaluate(referenceWorkload);
  // Observe the visible tick on the same animation frames that record its timing. A locator backs off
  // between polls and can miss the last frames before the deadline on a busy map.
  const ready = () => page.waitForFunction(() => {
    const pane = document.querySelector<HTMLElement>(".orbit-pane[data-live-tick]");
    return pane?.checkVisibility() && pane.clientWidth > 0 && pane.clientHeight > 0 &&
      "live" in (window as unknown as { __marks: object }).__marks;
  }, undefined, { polling: "raf", timeout: budgetTimeout(liveBudget, reference) });
  await openWithWorkspace(page, url, { ...emptyWorkspace(), active: project.id, societies: [project] });
  await ready();
  const cold = await read();
  const runs = (ms = Infinity): string => (ms / reference).toFixed(1) + " runs (" + Math.round(ms) + " ms, the reference " + reference.toFixed(1) + " ms)";
  assert.ok((cold.marks["map"] ?? Infinity) < mapBudget * reference, "the first map drawn at " + runs(cold.marks["map"]));
  assert.ok((cold.marks["live"] ?? Infinity) < liveBudget * reference, "the first live tick at " + runs(cold.marks["live"]));

  // The saved workspace and the worker's cached session carry over.
  await sessionKept(page);
  await page.goto(url);
  await ready();
  const second = await read();
  const stalls = mainThreadStalls(second.tasks, reference);
  assert.deepEqual(stalls, [], "main-thread stalls longer than the reference workload (" + reference.toFixed(1) + " ms): " + JSON.stringify(stalls));
  assert.deepEqual(errors, []);
});
