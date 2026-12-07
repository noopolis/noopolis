// Guards that the real-map Florence never freezes the page: from navigation through its first live tick, opening a
// landmark and panning, the main thread runs no stall longer than the reference workload.
import assert from "node:assert/strict";
import { test } from "vitest";
import { emptyWorkspace } from "@noopolis/model";
import { florenceSociety } from "../src/simulation/catalog/index.ts";
import { driver, launchChrome } from "./chrome-driver.ts";
import { choosePlace } from "./place-finder-driver.ts";
import { painted } from "./time-driver.ts";
import { mainThreadStalls, referenceWorkload } from "./workload-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

test("Florence opens, plays, opens a building and pans with no long task on the main thread", { skip: !driver, timeout: 40000 }, async (t) => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const project = florenceSociety();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    const tasks: [start: number, duration: number][] = [];
    Object.assign(window, { __longTasks: tasks });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) tasks.push([Math.round(entry.startTime), Math.round(entry.duration)]);
    }).observe({ type: "longtask", buffered: true });
  });
  const url = new URL("../dist/offline.html?page=canvas&project=" + project.id + "#world", import.meta.url);
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });
  const pane = page.locator(".orbit-pane");
  await page.locator(".orbit-pane[data-live-tick]").waitFor();

  await choosePlace(page, "duomo");
  await page.locator('.orbit-pane[data-cutaway="duomo"]').waitFor();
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

  const tasks = await page.evaluate(() => (window as unknown as { __longTasks: [number, number][] }).__longTasks);
  const reference = await page.evaluate(referenceWorkload);
  const stalls = mainThreadStalls(tasks, reference);
  assert.deepEqual(stalls, [], "main-thread stalls longer than the reference workload (" + reference.toFixed(1) + " ms): " + JSON.stringify(stalls));
  assert.deepEqual(errors, []);
});
