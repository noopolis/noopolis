// Guards how the built site loads: every page's HTML carries its shell before any script runs, the shell paints
// within budget, the home page never downloads three.js or the simulation engines, and the editor chrome works
// while the world and simulation chunks have not arrived at all.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { beforeAll, describe, test } from "vitest";
import type { Browser } from "playwright-core";
import { emptyWorkspace, validateSociety } from "@noopolis/model";
import { launchChrome } from "./chrome-driver.ts";
import { serveDist, type StaticSite } from "./static-site-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

const driver = process.env.NOOPOLIS_PLAYWRIGHT;
// The lazy chunks: three.js with the world engines, the Simfile and Spawnfile engines and the export checks.
const lazy = /\/assets\/(manifest|engine-payload|check-payload)-[^/]+\.js$/;
// Measured on an M-series Mac: the shell paints in about 30 ms and the home page loads 1.52 MB of JavaScript.
// The paint budget leaves room for a 4-core CI runner at a 1.6 CPU quota; the size budget fails when a heavy
// module (three.js, an engine payload) slips back into the entry chunk.
const paintBudget = 1000;
const homeScriptBudget = 1_750_000;
// The longest main-thread task while a heavy world loads, in runs of a fixed reference workload timed in the same
// page, so the budget means the same on a fast Mac, a throttled CPU and a slow CI runner. Measured on an M-series Mac
// at 1x and at a 4x CPU throttle with software WebGL: compiling Canal Metropolis's session on the main thread took one
// task of 35 to 51 runs (850 to 950 ms at 1x, 3.5 to 6 s at 4x); on the worker, with the engine mounting in slices, the
// longest task is 3.5 to 7.6 runs (the app's first render or one step of the mount).
const longTaskBudget = 16;

// The reference workload: building, serialising, parsing, sorting and indexing records, the kind of work a session
// compile does (about 22 ms on an M-series Mac, 90 ms at a 4x throttle). The median of seven runs, in milliseconds;
// it runs in the page, so it is self-contained.
function referenceWorkload(): number {
  const times: number[] = [];
  for (let run = 0; run < 7; run++) {
    const start = performance.now();
    const records = Array.from({ length: 60_000 }, (_, i) => ({ id: "r" + i, value: (i * 7919) % 10_007, tags: [i % 3, i % 5, i % 7] }));
    const copy: typeof records = JSON.parse(JSON.stringify(records));
    copy.sort((a, b) => a.value - b.value || a.id.localeCompare(b.id));
    if (new Map(copy.map((record) => [record.id, record])).size !== records.length) throw Error("The reference workload lost records.");
    times.push(performance.now() - start);
  }
  return times.sort((a, b) => a - b)[3] ?? 0;
}

describe.skipIf(!driver)("the app shell and its loading layers", () => {
  let browser: Browser, site: StaticSite;
  beforeAll(async () => {
    browser = await launchChrome();
    site = await serveDist();
    return async () => {
      await browser.close();
      await site.close();
    };
  });

  for (const [route, chrome] of [["", ".workspace-sidebar"], ["library/", ".workspace-sidebar"], ["canvas/", ".rail"], ["agents/", ".rail"]] as const)
    test(`/${route} paints its shell with JavaScript off`, async () => {
      const context = await browser.newContext({ javaScriptEnabled: false });
      try {
        const page = await context.newPage();
        await page.goto(site.origin + route);
        await page.locator(`[data-shell="static"] .topbar`).waitFor();
        await page.locator(`[data-shell="static"] ${chrome}`).waitFor();
        await page.locator(`[data-shell="static"] .work-area`).waitFor();
        if (route.startsWith("canvas")) await page.locator(".skeleton-dock").waitFor();
      } finally {
        await context.close();
      }
    });

  test("the offline file carries the shell ahead of its code and the one deferred script that runs it", async () => {
    const html = await readFile(new URL("../dist/offline.html", import.meta.url), "utf8");
    const body = html.slice(html.indexOf("<body"));
    assert.ok(body.indexOf('data-shell="static"') >= 0, "the offline body has no static shell");
    assert.ok(body.indexOf('data-shell="static"') < body.indexOf('<script type="text/plain" id="noopolis-app">'), "the shell must come before the code");
    assert.ok(body.indexOf('<script type="text/plain" id="noopolis-app">') < body.indexOf('<script type="module">'), "the code must come before its loader");
    assert.equal(html.match(/<script type="module">/g)?.length, 1);
    assert.equal(html.match(/<script type="text\/plain" id="noopolis-app">/g)?.length, 1);
  });

  test("the home page paints within budget and loads no world or simulation chunk", async () => {
    const page = await browser.newPage();
    try {
      const scripts: string[] = [];
      page.on("request", (request) => { if (request.url().endsWith(".js")) scripts.push(request.url()); });
      await page.goto(site.origin, { waitUntil: "load" });
      await page.getByRole("link", { name: "Library" }).first().waitFor();
      await page.evaluate(() => new Promise<void>((done) => requestIdleCallback(() => done(), { timeout: 2000 })));
      // A loaded runner reports the paint entry a little after the paint itself, so wait for it.
      const paint = await page.evaluate(() => new Promise<number>((done) => {
        new PerformanceObserver((list, observer) => {
          const entry = list.getEntriesByName("first-contentful-paint")[0];
          if (!entry) return;
          observer.disconnect();
          done(entry.startTime);
        }).observe({ type: "paint", buffered: true });
      }));
      const bytes = await page.evaluate(() => performance.getEntriesByType("resource").filter((e) => e.name.endsWith(".js"))
        .reduce((sum, e) => sum + (e as PerformanceResourceTiming).decodedBodySize, 0));
      assert.deepEqual(scripts.filter((url) => lazy.test(url)), []);
      assert.ok(paint < paintBudget, `first contentful paint took ${Math.round(paint)} ms`);
      assert.ok(bytes > 0 && bytes < homeScriptBudget, `the home page loaded ${bytes} bytes of JavaScript`);
    } finally {
      await page.close();
    }
  });

  test("a heavy world reaches its live frame with no main-thread task near the old session compile", async () => {
    const { registryDocument } = await import("../src/simulation/catalog/index.ts");
    const society = validateSociety(registryDocument("society/canal-metropolis"));
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    try {
      await page.addInitScript(() => {
        const tasks: number[] = [];
        Object.assign(window, { __tasks: tasks });
        new PerformanceObserver((list) => { for (const entry of list.getEntries()) tasks.push(entry.duration); }).observe({ type: "longtask" });
      });
      await openWithWorkspace(page, site.origin + "canvas/?project=" + society.id + "#world",
        { ...emptyWorkspace(), active: society.id, societies: [society] });
      await page.locator(".orbit-pane[data-live-tick]").waitFor();
      const longest = await page.evaluate(() => Math.max(0, ...(window as unknown as { __tasks: number[] }).__tasks));
      const reference = await page.evaluate(referenceWorkload);
      const ratio = longest / reference;
      assert.ok(ratio < longTaskBudget, `the longest main-thread task took ${Math.round(longest)} ms, ${ratio.toFixed(1)} times the ` +
        `reference workload (${reference.toFixed(1)} ms)`);
    } finally {
      await page.close();
    }
  });

  test("the editor chrome works while the world and simulation chunks are held back", async () => {
    const { registryDocument } = await import("../src/simulation/catalog/index.ts");
    const society = validateSociety(registryDocument("skin/metropolis"));
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    try {
      const held: string[] = [];
      await page.route(lazy, (route) => { held.push(route.request().url()); return route.abort(); });
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      const url = new URL("canvas/", site.origin);
      url.searchParams.set("project", society.id);
      url.hash = "world";
      await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: society.id, societies: [society] });
      // The app took over the static shell, and the world's layout layer drew without three.js.
      await page.locator(".topbar .project-nameplate", { hasText: society.name }).waitFor();
      await page.locator('.orbit-pane[data-world-layer="layout"]').waitFor();
      await page.locator(".world-preview").waitFor({ state: "attached" });
      await page.locator(".live-dock").waitFor();
      assert.equal(await page.locator('[data-shell="static"]').count(), 0);
      assert.ok(held.some((url) => url.includes("/manifest-")), "the world chunk was never asked for");
      // The chrome is usable: the view picker switches to the canvas and the rail leads to the agents page.
      await page.getByRole("button", { name: "Canvas" }).click();
      await page.locator('[data-pane="canvas"]:not([hidden])').waitFor();
      await page.getByRole("link", { name: "Agents" }).click();
      await page.waitForURL(/\/agents\b/);
      await page.locator('.shell[data-page="agents"] .rail').waitFor();
      assert.deepEqual(errors, []);
    } finally {
      await page.close();
    }
  });
});
