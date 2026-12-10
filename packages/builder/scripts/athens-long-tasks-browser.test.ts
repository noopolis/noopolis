// Guards that Classical Athens never freezes the main thread: from navigation through its first live tick
// at 60x speed, opening the Parthenon cutaway and panning, no main-thread task exceeds 50 ms.
import assert from "node:assert/strict";
import { test } from "vitest";
import { emptyWorkspace } from "@noopolis/model";
import { athensSociety } from "../src/simulation/cities/index.ts";
import { driver, launchChrome } from "./chrome-driver.ts";
import { choosePlace } from "./place-finder-driver.ts";
import { painted } from "./time-driver.ts";
import { mainThreadStalls, referenceWorkload } from "./workload-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

test("Athens opens, plays at 60x, opens the Parthenon and pans with no long task on the main thread", { skip: !driver, timeout: 40000 }, async (t) => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const project = athensSociety();
  // Cities open at 1x; this check needs the city to move at 60x.
  project.liveSession = { ...project.liveSession, speed: 60 };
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
  const dock = page.locator(".live-dock");
  assert.equal(await dock.getAttribute("data-live-speed"), "60", "Athens plays at 60x speed");
  await page.waitForFunction(() => Number(document.querySelector(".orbit-pane")?.getAttribute("data-live-tick") ?? 0) >= 3);

  await choosePlace(page, "parthenon");
  await page.locator('.orbit-pane[data-cutaway="parthenon"]').waitFor();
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
