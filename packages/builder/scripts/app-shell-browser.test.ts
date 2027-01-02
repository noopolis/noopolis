// Guards how the built site loads: every page's HTML carries its shell before any script runs, the shell paints
// within budget, the home page never downloads three.js or the simulation engines, and the editor chrome works
// while the world and simulation chunks have not arrived at all.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { beforeAll, describe, test } from "vitest";
import type { Browser } from "playwright-core";
import { emptyWorkspace, STORAGE, validateSociety } from "@noopolis/model";
import { launchChrome } from "./chrome-driver.ts";
import { serveDist, type StaticSite } from "./static-site-driver.ts";
import { referenceWorkload } from "./workload-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";
import { distFile } from "./dist-driver.ts";
import { assertCityFadeBrightness, watchCityReveal } from "./city-opening-fade-browser-support.ts";

const driver = process.env.NOOPOLIS_PLAYWRIGHT;
const benchmarks = process.env.NOOPOLIS_BENCHMARKS === "1";
// The lazy chunks: three.js with the world engines, the Simfile and Spawnfile engines and the export checks.
const lazy = /\/assets\/(manifest|engine-payload|check-payload)-[^/]+\.js$/;
// Measured on an M-series Mac: the shell paints in about 30 ms and the home page loads 1.52 MB of JavaScript.
// The paint budget leaves room for a 4-core CI runner at a 1.6 CPU quota; the size budget fails when a heavy
// module (three.js, an engine payload) slips back into the entry chunk.
const paintBudget = 1000;
const homeScriptBudget = 1_750_000;
// The longest main-thread task while a heavy world loads, in runs of a fixed reference workload timed in the same
// page, so the budget means the same on a fast Mac, a throttled CPU and a slow CI runner. Measured on an M-series Mac
// at 1x and at a 4x CPU throttle with software WebGL: compiling a city's session on the main thread took one
// task of 35 to 51 runs (850 to 950 ms at 1x, 3.5 to 6 s at 4x); on the worker, with the engine mounting in slices, the
// longest task is 3.5 to 7.6 runs (the app's first render or one step of the mount).
const longTaskBudget = 16;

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

  for (const [route, chrome] of [["", ".our-picks-grid"], ["library/", ".workspace-sidebar"], ["canvas/", ".v33-crumbs"], ["agents/", ".rail"]] as const)
    test(`/${route} paints its shell with JavaScript off`, async () => {
      const context = await browser.newContext({ javaScriptEnabled: false });
      try {
        const page = await context.newPage();
        await page.goto(site.origin + route);
        await page.locator(`[data-shell="static"]:visible .topbar`).waitFor();
        await page.locator(`[data-shell="static"]:visible ${chrome}`).waitFor();
        await page.locator(`[data-shell="static"]:visible .work-area`).waitFor();
        if (route.startsWith("canvas")) await page.locator(".skeleton-dock").waitFor();
        if (!route) {
          await page.getByRole("link", { name: /^New simulation/ }).click();
          await page.locator('[data-shell="static"][data-home-mode="scene"]:visible').waitFor();
        }
      } finally {
        await context.close();
      }
    });

  test("the landing paints before the picker and app module downloads", async () => {
    const page = await browser.newPage();
    try {
      await page.goto(site.origin, { waitUntil: "commit" });
      await page.locator('.welcome-tools button[data-id="new"]').waitFor();
      const timing = await page.evaluate(() => ({
        paint: performance.getEntriesByName("first-contentful-paint")[0]?.startTime,
        entry: performance.getEntriesByType("resource")
          .find(({ name }) => /\/assets\/index-[^/]+\.js$/.test(name))?.startTime,
        picker: performance.getEntriesByType("resource")
          .find(({ name }) => /\/assets\/picker-boot-[^/]+\.js$/.test(name))?.startTime,
      }));
      assert.ok(timing.paint && timing.entry && timing.picker && timing.paint <= Math.min(timing.entry, timing.picker), JSON.stringify(timing));
    } finally {
      await page.close();
    }
  });

  test("New simulation shows built-in choices while its full controls load", async () => {
    const page = await browser.newPage();
    try {
      let noteRequest = (): void => {};
      let release = (): void => {};
      const requested = new Promise<void>((done) => { noteRequest = done; });
      const held = new Promise<void>((done) => { release = done; });
      await page.route(/\/assets\/NewSimulation-[^/]+\.js$/, async (route) => {
        noteRequest();
        await held;
        await route.continue();
      });
      try {
        await page.goto(site.origin);
        await page.locator('.welcome-tools button[data-id="new"]').click();
        await Promise.race([requested, page.locator("#blank-project").waitFor().then(() => {
          assert.fail("the picker drew before its chunk arrived");
        })]);
        await page.locator("[data-early-picker]:visible").getByRole("button", { name: /Amsterdam/ }).first().waitFor();
        assert.equal(await page.locator("#blank-project").count(), 0);
      } finally {
        release();
      }
      await page.locator("#blank-project").waitFor();
      assert.equal(new URL(page.url()).searchParams.get("start"), "new");
      await page.reload();
      await page.locator("#blank-project").waitFor();
      await page.locator('[data-scene-choice="empty-town"] .ns-row-trigger').click();
      await page.locator("[data-start-scene]").click();
      await page.waitForURL(/\/canvas\/?\?project=/);
      await page.getByRole("link", { name: "My projects", exact: true }).waitFor();
      await page.goBack();
      await page.locator("#blank-project").waitFor();
    } finally {
      await page.close();
    }
  });

  test("the direct picker shows saved project names and covers before the app loads", async () => {
    const page = await browser.newPage();
    let release = (): void => {};
    const held = new Promise<void>((done) => { release = done; });
    try {
      await page.addInitScript((key) => localStorage.setItem(key, JSON.stringify({
        version: 1, active: "rome", societies: [{ id: "rome", name: "My saved Rome", worldLayout: "rome" }],
      })), STORAGE);
      await page.route(/\/assets\/index-[^/]+\.js$/, async (route) => {
        await held;
        await route.continue();
      });
      await page.goto(site.origin + "?start=new", { waitUntil: "commit" });
      const saved = page.getByRole("link", { name: "My saved Rome", exact: true });
      await saved.waitFor();
      assert.match(await saved.locator("img").getAttribute("src") ?? "", /rome/i);
      assert.equal(await page.locator("#blank-project").count(), 0);
    } finally {
      release();
      await page.close();
    }
  });

  test("the early phone picker reacts to taps and hands one launch to the app", async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "no-preference" });
    let releaseFrame = (): void => {}, unblock = (): void => {};
    const heldFrame = new Promise<void>((done) => { releaseFrame = done; });
    const held = new Promise<void>((done) => { unblock = done; });
    try {
      await page.route(/\/assets\/index-[^/]+\.js$/, async (route) => {
        await held;
        await route.continue();
      });
      await page.route(/picker-opening-frame-[^/]+\.html$/, async (route) => {
        await heldFrame;
        await route.continue();
      });
      await page.addInitScript(() => document.addEventListener("click", (event) => {
        const button = event.target instanceof Element && event.target.closest("[data-picker-launch]");
        if (!button) return;
        const start = performance.now();
        requestAnimationFrame(() => {
          if (document.getElementById("opening-editor")?.getClientRects().length) {
            document.documentElement.dataset["openingFrameMs"] = String(performance.now() - start);
          }
        });
      }, true));
      await page.goto(site.origin + "?start=new", { waitUntil: "commit" });
      const cities = page.getByRole("tab", { name: /Cities/ });
      await cities.tap();
      assert.equal(await cities.getAttribute("aria-selected"), "true");
      const berlin = page.locator('[data-early-choice="berlin"] .ns-row-trigger');
      assert.equal(await berlin.getAttribute("aria-expanded"), "false");
      await berlin.tap();
      await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => done())));
      assert.equal(await berlin.getAttribute("aria-expanded"), "true");
      await page.getByRole("button", { name: "Options", exact: true }).tap();
      assert.equal(await page.getByRole("button", { name: "Loading options…" }).getAttribute("aria-busy"), "true");
      await page.getByRole("tab", { name: /All/ }).tap();
      await page.locator('[data-early-choice="template:society-amsterdam"] .ns-row-trigger').tap();
      await page.getByRole("button", { name: "Start Amsterdam", exact: true }).tap();
      const opening = page.locator('#app button[data-picker-launch="template:society-amsterdam"]');
      const frame = page.locator("#opening-editor");
      await frame.waitFor();
      assert.equal(await frame.locator(".topbar-project").textContent(), "Amsterdam");
      const painted = page.locator("html[data-opening-frame-ms]");
      await painted.waitFor({ state: "attached" });
      const elapsed = await painted.getAttribute("data-opening-frame-ms");
      assert.ok(Number(elapsed) <= 100, "the opening frame draws before its markup arrives: " + elapsed + " ms");
      const fallbackPane = await frame.locator(".orbit-pane").boundingBox();
      releaseFrame();
      await frame.locator(".opening-project-name").waitFor();
      assert.deepEqual(await frame.locator(".orbit-pane").boundingBox(), fallbackPane);
      const paneBefore = await frame.locator(".orbit-pane").boundingBox();
      const preview = frame.locator("canvas[data-opening-overview]");
      await preview.waitFor();
      const previewCamera = (await preview.getAttribute("data-opening-camera"))!.split(" ").map(Number);
      assert.equal(await opening.getAttribute("aria-busy"), "true");
      assert.equal(await opening.isDisabled(), true);
      assert.equal(await page.locator('link[rel="prefetch"][href*="cities/"]').count(), 0);
      await watchCityReveal(page);
      unblock();
      await page.waitForURL(/\/canvas\/?\?project=/);
      await frame.waitFor({ state: "detached" });
      const paneAfter = await page.locator("#app .orbit-pane").boundingBox();
      assert.deepEqual(paneAfter, paneBefore, "the world pane keeps its bounds when the editor takes over");
      const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "{}").societies?.length, STORAGE);
      assert.equal(saved, 1);
      const realFrame = page.locator('#app .orbit-pane[data-world-layer="meshes"][data-camera]');
      await realFrame.waitFor({ timeout: 60_000 });
      await assertCityFadeBrightness(page);
      assert.equal(await page.locator("html").getAttribute("data-tiles-at-reveal"), "0",
        "the city reveals only after the visible map tiles have drawn");
      const realCamera = (await realFrame.getAttribute("data-camera"))!.split(" ").slice(2, 5).map(Number);
      assert.equal(realCamera.length, 3);
      assert.ok(realCamera.every((value, i) => Math.abs(value - previewCamera[i]!) < .5),
        `the city keeps its opening camera: ${previewCamera.join(" ")} to ${realCamera.join(" ")}`);
    } finally {
      releaseFrame();
      unblock();
      await page.close();
    }
  });

  test("an early Options tap opens the full options panel when ready", async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    let unblock = (): void => {};
    const held = new Promise<void>((done) => { unblock = done; });
    try {
      await page.route(/\/assets\/index-[^/]+\.js$/, async (route) => {
        await held;
        await route.continue();
      });
      await page.goto(site.origin + "?start=new", { waitUntil: "commit" });
      await page.getByRole("button", { name: "Options", exact: true }).tap();
      assert.equal(await page.getByRole("button", { name: "Loading options…" }).getAttribute("aria-busy"), "true");
      unblock();
      await page.getByRole("textbox", { name: "Simulation name" }).waitFor();
      assert.equal(new URL(page.url()).searchParams.get("start"), "new");
    } finally {
      unblock();
      await page.close();
    }
  });

  test("Cancel returns from an early picker before the app loads", async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    let unblock = (): void => {};
    const held = new Promise<void>((done) => { unblock = done; });
    try {
      await page.route(/\/assets\/index-[^/]+\.js$/, async (route) => {
        await held;
        await route.continue();
      });
      await page.goto(site.origin + "?start=new", { waitUntil: "commit" });
      await page.getByRole("link", { name: "Cancel", exact: true }).tap({ noWaitAfter: true });
      await page.waitForURL(site.origin, { waitUntil: "commit" });
      await page.locator(".our-picks-grid").waitFor();
    } finally {
      unblock();
      await page.close();
    }
  });

  test("a failed direct picker load shows a retry in its loading frame", async () => {
    const page = await browser.newPage();
    try {
      await page.route(/\/assets\/NewSimulation-[^/]+\.js$/, (route) => route.abort(), { times: 1 });
      await page.goto(site.origin + "?start=new");
      await page.getByRole("alert").filter({ hasText: "Could not load the simulation choices." }).waitFor();
      await page.getByRole("button", { name: "Retry", exact: true }).click();
      await page.locator("#blank-project").waitFor();
    } finally {
      await page.close();
    }
  });

  test("the bundled offline file opens the project picker without network files", async () => {
    const page = await browser.newPage({ offline: true });
    try {
      const file = distFile("offline.html");
      file.searchParams.set("start", "new");
      await page.goto(file.href, { waitUntil: "commit" });
      await page.locator("#blank-project .ns-row-trigger").first().waitFor();
      assert.equal(await page.locator("#picker-card-data").count(), 0);
    } finally {
      await page.close();
    }
  });

  test("the offline file carries the shell ahead of its code and the one deferred script that runs it", async () => {
    const html = await readFile(distFile("offline.html"), "utf8");
    const body = html.slice(html.indexOf("<body"));
    assert.ok(body.indexOf('data-shell="static"') >= 0, "the offline body has no static shell");
    assert.ok(body.indexOf('data-shell="static"') < body.indexOf('<script type="text/plain" id="noopolis-app">'), "the shell must come before the code");
    assert.ok(body.indexOf('<script type="text/plain" id="noopolis-app">') < body.indexOf('<script type="module">'), "the code must come before its loader");
    assert.equal(html.match(/<script type="module">/g)?.length, 1);
    assert.equal(html.match(/<script type="text\/plain" id="noopolis-app">/g)?.length, 1);
  });

  test("the home page loads no world or simulation chunk and stays within bundle size", async () => {
    const page = await browser.newPage();
    try {
      const scripts: string[] = [];
      page.on("request", (request) => { if (request.url().endsWith(".js")) scripts.push(request.url()); });
      await page.goto(site.origin, { waitUntil: "load" });
      await page.locator('.welcome-tools button[data-id="new"]').waitFor();
      await page.evaluate(() => new Promise<void>((done) => requestIdleCallback(() => done(), { timeout: 2000 })));
      const bytes = await page.evaluate(() => performance.getEntriesByType("resource").filter((e) => e.name.endsWith(".js"))
        .reduce((sum, e) => sum + (e as PerformanceResourceTiming).decodedBodySize, 0));
      assert.deepEqual(scripts.filter((url) => lazy.test(url)), []);
      assert.ok(bytes > 0 && bytes < homeScriptBudget, `the home page loaded ${bytes} bytes of JavaScript`);
      if (benchmarks) {
        // A loaded runner reports the paint entry a little after the paint itself, so wait for it.
        const paint = await page.evaluate(() => new Promise<number>((done) => {
          new PerformanceObserver((list, observer) => {
            const entry = list.getEntriesByName("first-contentful-paint")[0];
            if (!entry) return;
            observer.disconnect();
            done(entry.startTime);
          }).observe({ type: "paint", buffered: true });
        }));
        assert.ok(paint < paintBudget, `first contentful paint took ${Math.round(paint)} ms`);
      }
    } finally {
      await page.close();
    }
  });

  test("a heavy world reaches its live frame with no main-thread task near the old session compile", { skip: !benchmarks }, async () => {
    const { registryDocument } = await import("../src/simulation/catalog/index.ts");
    const society = validateSociety(registryDocument("society/amsterdam"));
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
      // The chrome is usable: the view picker switches to the team graph and the project menu leads to the agents page.
      await page.getByRole("button", { name: "Team graph" }).click();
      await page.locator('[data-pane="canvas"]:not([hidden])').waitFor();
      await page.locator(".v33-project-trigger").click();
      await page.getByRole("menuitem", { name: /^Agents/ }).click();
      await page.waitForURL(/\/agents\b/);
      await page.locator('.shell[data-page="agents"] .rail').waitFor();
      assert.deepEqual(errors, []);
    } finally {
      await page.close();
    }
  });
});
