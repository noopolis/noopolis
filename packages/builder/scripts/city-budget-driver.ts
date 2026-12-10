// The two browser checks every real-map preset passes (docs/city-fidelity.md, Budgets): its first map drawn and its
// first live tick within a budget of runs of the reference workload timed in the same page, with no long task on a
// second visit; and opening a building in cutaway and panning with no main-thread stall longer than the reference
// workload allows (workload-driver.ts: 50 ms on a quiet machine, scaled with the host's slowdown).
import assert from "node:assert/strict";
import type { TestContext } from "vitest";
import { emptyWorkspace, type Society } from "@noopolis/model";
import { launchChrome } from "./chrome-driver.ts";
import { choosePlace } from "./place-finder-driver.ts";
import { serveDist } from "./static-site-driver.ts";
import { painted } from "./time-driver.ts";
import { mainThreadStalls, referenceWorkload, sessionKept } from "./workload-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

declare global {
  interface Window {
    __marks?: Record<string, number>;
    __longTasks?: [number, number][];
  }
}

// Runs in the page before it loads: long tasks, the first WebGL draw and the first live tick.
const watch = (): void => {
  const marks: Record<string, number> = {}, tasks: [number, number][] = [];
  window.__marks = marks;
  window.__longTasks = tasks;
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) tasks.push([Math.round(entry.startTime), Math.round(entry.duration)]);
  }).observe({ type: "longtask", buffered: true });
  const proto = WebGL2RenderingContext.prototype;
  for (const name of ["drawArrays", "drawElements"] as const) {
    const draw: (...args: never[]) => void = proto[name];
    Object.defineProperty(proto, name, { configurable: true, value(this: WebGL2RenderingContext, ...args: never[]) {
      marks["map"] ??= performance.now();
      Reflect.apply(draw, this, args);
    } });
  }
  const check = (): void => {
    if (document.querySelector(".orbit-pane[data-live-tick]")) marks["live"] ??= performance.now();
    else requestAnimationFrame(check);
  };
  requestAnimationFrame(check);
};

const read = (page: import("playwright-core").Page) =>
  page.evaluate(() => ({ marks: window.__marks ?? {}, tasks: window.__longTasks ?? [] }));

async function opened(t: TestContext, project: Society) {
  const browser = await launchChrome(), site = await serveDist();
  t.onTestFinished(async () => { await browser.close(); await site.close(); });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(watch);
  const url = site.origin + "canvas/?project=" + project.id + "#world";
  await openWithWorkspace(page, url, { ...emptyWorkspace(), active: project.id, societies: [project] });
  await page.locator(".orbit-pane[data-live-tick]").waitFor();
  await page.waitForFunction(() => "live" in (window.__marks ?? {}));
  return { page, url, errors };
}

/** The first map within `map` and the first live tick within `live` reference runs; no long task on a second visit. */
export async function assertLoadBudget(t: TestContext, project: Society, budget: { map: number; live: number }): Promise<void> {
  const { page, url, errors } = await opened(t, project);
  const cold = await read(page), reference = await page.evaluate(referenceWorkload);
  const runs = (ms = Infinity): string => (ms / reference).toFixed(1) + " runs (" + Math.round(ms) + " ms, the reference " + reference.toFixed(1) + " ms)";
  assert.ok((cold.marks["map"] ?? Infinity) < budget.map * reference, "the first map drawn at " + runs(cold.marks["map"]));
  assert.ok((cold.marks["live"] ?? Infinity) < budget.live * reference, "the first live tick at " + runs(cold.marks["live"]));

  await sessionKept(page);
  await page.goto(url);
  await page.locator(".orbit-pane[data-live-tick]").waitFor();
  await page.waitForFunction(() => "live" in (window.__marks ?? {}));
  const second = await read(page), stalls = mainThreadStalls(second.tasks, reference);
  assert.deepEqual(stalls, [], "stalls on a second visit (start and duration in ms), the reference " + reference.toFixed(1) + " ms: " + JSON.stringify(stalls));
  assert.deepEqual(errors, []);
}

/** From navigation through the first live tick, opening `place` in cutaway and panning: no long task. */
export async function assertNoLongTasks(t: TestContext, project: Society, place: string): Promise<void> {
  const { page, errors } = await opened(t, project);
  const pane = page.locator(".orbit-pane");
  await choosePlace(page, place);
  await page.locator('.orbit-pane[data-cutaway="' + place + '"]').waitFor();
  await painted(page);

  const box = await page.locator("#orbit").boundingBox();
  assert.ok(box);
  const camera = await pane.getAttribute("data-camera");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  for (let step = 1; step <= 20; step++) {
    await page.mouse.move(box.x + box.width / 2 + step * 15, box.y + box.height / 2 + step * 6);
    await painted(page);
  }
  await page.mouse.up();
  await painted(page);
  assert.notEqual(await pane.getAttribute("data-camera"), camera, "the drag pans the view");

  const { tasks } = await read(page), reference = await page.evaluate(referenceWorkload), stalls = mainThreadStalls(tasks, reference);
  assert.deepEqual(stalls, [], "stalls (start and duration in ms), the reference " + reference.toFixed(1) + " ms: " + JSON.stringify(stalls));
  assert.deepEqual(errors, []);
}
