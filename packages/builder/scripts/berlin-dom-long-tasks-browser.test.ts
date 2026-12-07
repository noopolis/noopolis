// Guards that opening the Berliner Dom's cutaway never stalls the page. Opening a landmark builds the backdrop tile that
// holds it and asks which buildings stand in front of its open floor (a convex hull of each building's outline for every
// room), all in the frames right after the click. The map warms its landmark models while it has no tile to build and
// the occluder hulls are worked out once a building, so once the map is settled the click runs no task over 50 ms (the
// browser's own measure of a long task). The page's load is not measured here: berlin-long-tasks-browser.test.ts does.
import assert from "node:assert/strict";
import { test } from "vitest";
import { emptyWorkspace } from "@noopolis/model";
import { berlinSociety } from "../src/simulation/catalog/index.ts";
import { driver, launchChrome } from "./chrome-driver.ts";
import { choosePlace } from "./place-finder-driver.ts";
import { painted } from "./time-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

declare global {
  interface Window {
    __domTasks?: [number, number][];
  }
}

test("opening the Berliner Dom from a settled map runs no task over 50 ms", { skip: !driver, timeout: 60000 }, async (t) => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const project = berlinSociety();
  // A small canvas keeps the drawing itself (raster and GPU upload, which a loaded or software-GL runner makes slow) well
  // under the limit, so what is measured is the script work this test guards.
  const page = await browser.newPage({ viewport: { width: 640, height: 420 } });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    const tasks: [start: number, duration: number][] = [];
    window.__domTasks = tasks;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) tasks.push([Math.round(entry.startTime), Math.round(entry.duration)]);
    }).observe({ type: "longtask", buffered: true });
  });
  const url = new URL("../dist/offline.html?page=canvas&project=" + project.id + "#world", import.meta.url);
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });
  const pane = page.locator(".orbit-pane");
  await page.locator(".orbit-pane[data-live-tick]").waitFor();
  // The map is settled when no tile is left to build and its landmarks are warmed.
  await page.locator('.orbit-pane[data-map-tiles-pending="0"]').waitFor();
  await painted(page);
  await page.evaluate(() => { window.__domTasks!.length = 0; });

  await choosePlace(page, "berliner-dom");
  await page.locator('.orbit-pane[data-cutaway="berliner-dom"]').waitFor();
  await page.locator('.orbit-pane[data-map-tiles-pending="0"]').waitFor();
  await painted(page);
  assert.equal(await pane.getAttribute("data-cutaway"), "berliner-dom");

  const tasks = await page.evaluate(() => window.__domTasks ?? []);
  assert.deepEqual(tasks, [], "long tasks while the Dom opens (start and duration in ms): " + JSON.stringify(tasks));
  assert.deepEqual(errors, []);
});
