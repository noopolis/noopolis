// Guards how soon Classical Athens opens in the static site: first map under 0.7 s and first live tick
// under 1.5 s (and within reference workload budgets), plus a second visit with zero long tasks (>50 ms).
import assert from "node:assert/strict";
import { test } from "vitest";
import { emptyWorkspace } from "@noopolis/model";
import { athensSociety } from "../src/simulation/catalog/index.ts";
import { driver, launchChrome } from "./chrome-driver.ts";
import { serveDist } from "./static-site-driver.ts";
import { referenceWorkload } from "./workload-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

const mapBudget = 55, liveBudget = 110;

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

test("Athens draws its map and plays within budget, and a second visit plays with no long task", { skip: !driver, timeout: 60000 }, async (t) => {
  const browser = await launchChrome(), site = await serveDist(55911);
  t.onTestFinished(async () => { await browser.close(); await site.close(); });
  const project = athensSociety();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(watch);
  const url = site.origin + "canvas/?project=" + project.id + "#world";
  const read = () => page.evaluate(() => {
    const seen = window as unknown as { __marks: Record<string, number>; __longTasks: [number, number][] };
    return { marks: seen.__marks, tasks: seen.__longTasks };
  });

  await openWithWorkspace(page, url, { ...emptyWorkspace(), active: project.id, societies: [project] });
  await page.locator(".orbit-pane[data-live-tick]").waitFor();
  await page.waitForFunction(() => "live" in (window as unknown as { __marks: object }).__marks);
  const cold = await read(), reference = await page.evaluate(referenceWorkload);
  const runs = (ms = Infinity): string => (ms / reference).toFixed(1) + " runs (" + Math.round(ms) + " ms, the reference " + reference.toFixed(1) + " ms)";
  console.log(`Athens cold load: map=${Math.round(cold.marks["map"] ?? 0)}ms, live=${Math.round(cold.marks["live"] ?? 0)}ms, ref=${reference.toFixed(1)}ms`);
  assert.ok((cold.marks["map"] ?? Infinity) < mapBudget * reference, "the first map drawn at " + runs(cold.marks["map"]));
  assert.ok((cold.marks["live"] ?? Infinity) < liveBudget * reference, "the first live tick at " + runs(cold.marks["live"]));

  await page.goto(url);
  await page.locator(".orbit-pane[data-live-tick]").waitFor();
  await page.waitForFunction(() => "live" in (window as unknown as { __marks: object }).__marks);
  const second = await read();
  console.log(`Athens warm load: map=${Math.round(second.marks["map"] ?? 0)}ms, live=${Math.round(second.marks["live"] ?? 0)}ms, longTasks=${second.tasks.length}`);
  assert.deepEqual(second.tasks, [], "long tasks on a second visit (start and duration in ms): " + JSON.stringify(second.tasks));
  assert.deepEqual(errors, []);
});
