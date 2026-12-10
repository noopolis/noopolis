// Guards that Imperial Rome (AD 320) opens, runs at 60x, opens a landmark cutaway and pans with no stall longer than the reference workload.
import assert from "node:assert/strict";
import { test } from "vitest";
import { emptyWorkspace } from "@noopolis/model";
import { romeSociety } from "../src/simulation/cities/index.ts";
import { driver, launchChrome } from "./chrome-driver.ts";
import { choosePlace } from "./place-finder-driver.ts";
import { serveDist } from "./static-site-driver.ts";
import { painted } from "./time-driver.ts";
import { mainThreadStalls, referenceWorkload } from "./workload-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

test("Imperial Rome opens, plays at 60x, opens Curia Julia and pans with no long task on the main thread", { skip: !driver, timeout: 40000 }, async (t) => {
  const browser = await launchChrome(), site = await serveDist();
  t.onTestFinished(async () => { await browser.close(); await site.close(); });
  const project = romeSociety();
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
  const url = site.origin + "canvas/?project=" + project.id + "#world";
  // Warm static JS chunks once (just like load-budget), then measure the full navigation, 60x playback, cutaway and pan.
  await openWithWorkspace(page, url, { ...emptyWorkspace(), active: project.id, societies: [project] });
  await page.locator(".orbit-pane[data-live-tick]").waitFor();

  await page.goto(url);
  const pane = page.locator(".orbit-pane");
  await page.locator(".orbit-pane[data-live-tick]").waitFor();
  // Let the 60x simulation advance several live ticks while observing main-thread tasks.
  await page.waitForFunction(() => Number(document.querySelector(".orbit-pane")?.getAttribute("data-live-tick") ?? 0) >= 6);

  await choosePlace(page, "rome-curia");
  await page.locator('.orbit-pane[data-cutaway="rome-curia"]').waitFor();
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
