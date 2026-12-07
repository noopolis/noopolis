// Guards how soon the cropped Alexanderplatz, Berlin preset opens in the static site: its first map drawn and its
// first live tick within a tight budget of runs of the reference workload timed in the same page (workload-driver.ts),
// and a second visit reaches its first live tick with no long task.
import assert from "node:assert/strict";
import { test } from "vitest";
import { emptyWorkspace, validateSociety } from "@noopolis/model";
import { registryDocument } from "../src/simulation/catalog/index.ts";
import { driver, launchChrome } from "./chrome-driver.ts";
import { serveDist } from "./static-site-driver.ts";
import { referenceWorkload } from "./workload-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

const mapBudget = 45, liveBudget = 90;

declare global {
  interface Window {
    __marks?: Record<string, number>;
    __longTasks?: [number, number][];
  }
}

const watch = (): void => {
  const marks: Record<string, number> = {}, tasks: [number, number][] = [];
  window.__marks = marks;
  window.__longTasks = tasks;
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) tasks.push([Math.round(entry.startTime), Math.round(entry.duration)]);
  }).observe({ type: "longtask", buffered: true });
  const wrapDraw = <K extends "drawArrays" | "drawElements">(name: K): void => {
    const draw = WebGL2RenderingContext.prototype[name];
    Object.defineProperty(WebGL2RenderingContext.prototype, name, {
      configurable: true,
      value(this: WebGL2RenderingContext, ...args: Parameters<WebGL2RenderingContext[K]>) {
        marks["map"] ??= performance.now();
        Reflect.apply(draw, this, args);
      },
    });
  };
  wrapDraw("drawArrays");
  wrapDraw("drawElements");
  const check = (): void => {
    if (document.querySelector(".orbit-pane[data-live-tick]")) marks["live"] ??= performance.now();
    else requestAnimationFrame(check);
  };
  requestAnimationFrame(check);
};

test("Alexanderplatz, Berlin draws its cropped map and plays within budget, with no long task on a second visit", { skip: !driver, timeout: 60000 }, async (t) => {
  const browser = await launchChrome(), site = await serveDist();
  t.onTestFinished(async () => { await browser.close(); await site.close(); });
  const project = validateSociety(registryDocument("society/berlin-alexanderplatz"));
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(watch);
  const url = site.origin + "canvas/?project=" + project.id + "#world";
  const read = () => page.evaluate(() => ({ marks: window.__marks ?? {}, tasks: window.__longTasks ?? [] }));

  await openWithWorkspace(page, url, { ...emptyWorkspace(), active: project.id, societies: [project] });
  await page.locator(".orbit-pane[data-live-tick]").waitFor();
  await page.waitForFunction(() => !!window.__marks && "live" in window.__marks);
  const cold = await read(), reference = await page.evaluate(referenceWorkload);
  const runs = (ms = Infinity): string => (ms / reference).toFixed(1) + " runs (" + Math.round(ms) + " ms, the reference " + reference.toFixed(1) + " ms)";
  assert.ok((cold.marks["map"] ?? Infinity) < mapBudget * reference, "the first map drawn at " + runs(cold.marks["map"]));
  assert.ok((cold.marks["live"] ?? Infinity) < liveBudget * reference, "the first live tick at " + runs(cold.marks["live"]));

  await page.goto(url);
  await page.locator(".orbit-pane[data-live-tick]").waitFor();
  await page.waitForFunction(() => !!window.__marks && "live" in window.__marks);
  const second = await read();
  assert.deepEqual(second.tasks, [], "long tasks on a second visit (start and duration in ms): " + JSON.stringify(second.tasks));
  assert.deepEqual(errors, []);
});
