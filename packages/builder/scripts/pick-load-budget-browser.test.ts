// The early session can play normally while its crowd worker waits hundreds of ticks ahead.
// Exercise the actual home card and require the full population to appear, not just an idle dock.
import assert from "node:assert/strict";
import { test } from "vitest";
import { driver, launchChrome } from "./chrome-driver.ts";
import { painted } from "./time-driver.ts";
import { budgetTimeout, referenceWorkload } from "./workload-driver.ts";

const offline = new URL("../dist/offline.html", import.meta.url).href;
const viewport = { width: 1280, height: 800 };

function watch(): void {
  const issues: string[] = [];
  Object.assign(window, { loadingIssues: issues });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) if (entry.duration > 200) issues.push("task " + entry.duration + " ms");
  }).observe({ type: "longtask", buffered: true });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries() as (PerformanceEntry & { hadRecentInput: boolean; value: number })[])
      if (!entry.hadRecentInput) issues.push("shift " + entry.value);
  }).observe({ type: "layout-shift", buffered: true });
}

for (const slug of ["amsterdam", "scene-brewed-awakening", "scene-covid-couple"]) {
  test(slug + " opens from Our picks without stalls or shifting the controls", { skip: !driver, timeout: 90000 }, async (t) => {
    const browser = await launchChrome();
    t.onTestFinished(() => browser.close());
    const page = await browser.newPage({ viewport });
    const reference = await page.evaluate(referenceWorkload);
    await page.addInitScript(watch);
    await page.goto(offline);
    const card = page.locator('.our-picks [data-id="society-' + slug + '"]');
    await card.waitFor();
    const start = Date.now();
    const budget = (runs: number): { timeout: number } => ({ timeout: Math.max(1, budgetTimeout(runs, reference) - (Date.now() - start)) });
    await card.click();
    await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor(budget(220));
    await painted(page);
    await page.waitForFunction(() => document.querySelector<HTMLElement>(".orbit-pane")?.dataset["mapTilesPending"] === "0", null, budget(320));
    await painted(page);
    assert.deepEqual(await page.evaluate(() => Reflect.get(window, "loadingIssues") as string[]), []);
    if (slug === "amsterdam") {
      await page.waitForFunction(() => Number(document.querySelector<HTMLElement>(".orbit-pane")?.dataset["crowdTotal"]) >= 230_000,
        null, budget(850));
    }
  });
}
