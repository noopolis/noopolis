// Proves transient 503 failures (first request per page, 5% random, and mid-load outage) recover cleanly across
// Home covers, Amsterdam, Berlin, Rome and the Covid flat with single-address modules, bounded broken-chunk
// backoff (<= 8 bursts in 10 min fast time), stale 404 reload note, and zero retries or double loads on clean runs.
import assert from "node:assert/strict";
import path from "node:path";
import { emptyWorkspace, validateSociety, type Society } from "@noopolis/model";
import type { Browser } from "playwright-core";
import { beforeAll, describe, test } from "vitest";
import { registryDocument } from "../src/simulation/catalog/index.ts";
import { cityLimit, driver, launchChrome } from "./chrome-driver.ts";
import { assertSingleModuleAddress, installFastClock, serveFaultyDist } from "./load-retry-server.ts";
import { openPlaceFinder } from "./place-finder-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

interface CityReport {
  dressing: string; drawnCharacters: number; hasCarsChunk: boolean; carGlbCount: number;
  hasPeopleBin: boolean; characterFiles: string[];
}

const CAR_GLB_RE = /\/(?:hatch|estate|suv|van|saloon|box-city|pickup)-[\w-]+\.glb$/;
const STREET_CAMERAS: Partial<Record<string, Record<string, unknown>>> = {
  amsterdam: { cityAnchor: [-185, 0, -45], orbitPan: { x: 0, y: 0 }, yaw: 0.6, tilt: 0.42, zoom: 12 },
  rome: { cityAnchor: [191.5, 6.84, 86], orbitPan: { x: 0, y: 0 }, yaw: 1.2252, tilt: 0.08, zoom: 1 },
};

function isBrowserResourceError(text: string): boolean {
  return text.startsWith("Failed to load resource: the server responded with a status of 503");
}

function loadSociety(slug: string): Society {
  const society = validateSociety(registryDocument(`society/${slug}`));
  if (slug === "scene-covid-couple") society.liveSession = { ...society.liveSession, startMinute: 9 * 60 + 30 };
  return society;
}

async function checkHomeCovers(browser: Browser, origin: string, allow503Log: boolean): Promise<number> {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  const pageErrors: string[] = [], appErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error" && !(allow503Log && isBrowserResourceError(msg.text()))) appErrors.push(msg.text());
  });
  try {
    await page.goto(origin, { waitUntil: "domcontentloaded" });
    await page.locator(".our-picks .world-cover img").first().waitFor({ timeout: 60_000 });
    await page.waitForFunction(
      () => {
        const covers = Array.from(document.querySelectorAll<HTMLElement>(".our-picks .world-cover"));
        return covers.length > 0 && covers.every((c) => {
          const img = c.querySelector<HTMLImageElement>("img");
          return c.classList.contains("is-capture") && !!img && img.complete && img.naturalWidth > 0;
        });
      },
      undefined,
      { timeout: 60_000 },
    );
    const count = await page.locator(".our-picks .world-cover").count();
    assert.deepEqual(pageErrors, [], "home pageerrors");
    assert.deepEqual(appErrors, [], "home console errors");
    return count;
  } finally {
    await ctx.close();
  }
}

async function aimAtStreetCar(page: Awaited<ReturnType<Browser["newPage"]>>): Promise<void> {
  const carAt = await page.evaluate(() => {
    const detail: { items: Array<{ mode?: string; at?: number[] }> } = { items: [] };
    window.dispatchEvent(new CustomEvent("noopolis:capture-traffic", { detail }));
    return detail.items.find((item) => item.mode === "car" && Array.isArray(item.at) && item.at.length >= 3)?.at ?? null;
  });
  const [tx, , tz] = carAt ?? [-185, 0, -45];
  await page.evaluate((pose) => window.dispatchEvent(new CustomEvent("noopolis:camera-pose", { detail: pose })), {
    cityAnchor: [tx! + 10, 2.3, tz! + 10], yaw: Math.atan2(10, 10), tilt: 0.2, zoom: 19, captureFov: 55, orbitPan: { x: 0, y: 0 },
  });
}

async function openCityAndReport(
  browser: Browser, origin: string, slug: string, allow503Log: boolean, expected?: CityReport, allowOutageConsole = false,
): Promise<CityReport> {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  const pageErrors: string[] = [], appConsoleErrors: string[] = [];
  const okPaths = new Set<string>();
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error" && !allowOutageConsole && !(allow503Log && isBrowserResourceError(msg.text()))) appConsoleErrors.push(msg.text());
  });
  page.on("response", (res) => { if (res.status() === 200) okPaths.add(new URL(res.url()).pathname); });
  try {
    const society = loadSociety(slug);
    const view = {
      view: "3d", cityVersion: 2, canvasLayout: 2, focus: society.id,
      selected: society.rootGroupId || society.id, outline: false, inspectorOpen: false, cityTourSeen: true,
      ...STREET_CAMERAS[slug],
    };
    const capture = slug === "amsterdam" ? "&capture=landing" : "";
    await openWithWorkspace(
      page,
      `${origin}canvas/?project=${society.id}&look=detailed${capture}#world`,
      { ...emptyWorkspace(), active: society.id, societies: [society] },
      { ["noopolis.view.v2." + society.id]: JSON.stringify(view) },
      { "noopolis.look": "detailed" },
    );
    await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 120_000 });
    await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached", timeout: 120_000 });
    await page.waitForFunction(() => {
      const pending = document.querySelector<HTMLElement>(".orbit-pane")?.dataset["mapTilesPending"];
      return pending === undefined || Number(pending) === 0;
    }, undefined, { timeout: 120_000 });
    if (slug === "scene-covid-couple") {
      await openPlaceFinder(page);
      await page.getByRole("combobox", { name: "Search places, agents and vehicles" }).fill("Mara");
      await page.locator(".place-finder-result[data-type='agent'][data-place-id='mara']").click();
      await page.waitForFunction(() => Number(document.querySelector<HTMLElement>(".orbit-pane")?.dataset["drawnCharacters"]) >= 2, undefined, { timeout: 120_000 });
    } else {
      if (slug === "amsterdam") await aimAtStreetCar(page);
      const needCars = expected ? expected.hasCarsChunk : slug === "amsterdam";
      const needCarGlbs = expected ? expected.carGlbCount > 0 : slug === "amsterdam";
      const needPeople = expected ? expected.hasPeopleBin : slug === "amsterdam" || slug === "berlin";
      const deadline = Date.now() + (expected ? 60_000 : 20_000);
      while (Date.now() < deadline) {
        const paths = [...okPaths];
        if ((!needCars || paths.some((p) => p.includes("street-car-models")))
          && (!needCarGlbs || paths.some((p) => CAR_GLB_RE.test(p)))
          && (!needPeople || paths.some((p) => /\/people-[\w-]+\.bin$|\/people\.bin$/.test(p)))) break;
        await new Promise((done) => setTimeout(done, 250));
      }
    }
    const dataset = await page.locator(".orbit-pane").evaluate((el) => {
      const d = (el as HTMLElement).dataset;
      return { dressing: d["dressing"] ?? "", drawnCharacters: Number(d["drawnCharacters"] ?? 0) };
    });
    assert.deepEqual(pageErrors, [], `${slug} pageerrors`);
    assert.deepEqual(appConsoleErrors, [], `${slug} console errors`);
    const paths = [...okPaths];
    return {
      dressing: dataset.dressing,
      drawnCharacters: dataset.drawnCharacters,
      hasCarsChunk: paths.some((p) => p.includes("street-car-models")),
      carGlbCount: paths.filter((p) => CAR_GLB_RE.test(p)).length,
      hasPeopleBin: paths.some((p) => /\/people-[\w-]+\.bin$|\/people\.bin$/.test(p)),
      characterFiles: paths.filter((p) => /\/almagro-[a-z]+-[\w-]+\.glb$/.test(p)).map((p) => path.posix.basename(p)).sort(),
    };
  } finally {
    await ctx.close();
  }
}

function assertMatchesClean(slug: string, actual: CityReport, baseline: CityReport): void {
  assert.equal(actual.dressing, baseline.dressing, `${slug} dressing matches clean`);
  assert.equal(actual.hasCarsChunk, baseline.hasCarsChunk, `${slug} street-car-models matches clean`);
  assert.equal(actual.hasPeopleBin, baseline.hasPeopleBin, `${slug} people.bin matches clean`);
  if (baseline.carGlbCount > 0) assert.ok(actual.carGlbCount > 0, `${slug} loaded car GLBs`);
  if (slug === "scene-covid-couple") {
    assert.ok(actual.drawnCharacters >= 2, `${slug} drew both flat residents`);
    assert.deepEqual(actual.characterFiles, baseline.characterFiles, `${slug} character GLBs match clean`);
  }
}

const PROOF_SLUGS = ["amsterdam", "berlin", "rome", "scene-covid-couple"] as const;

describe.skipIf(!driver)("transient load retries and stale release reload", () => {
  let browser: Browser;
  let cleanHomeCovers = 0;
  const cleanReports = new Map<string, CityReport>();

  beforeAll(async () => {
    browser = await launchChrome();
    return async () => { await browser.close(); };
  });

  const ensureCleanBaseline = async (): Promise<void> => {
    if (cleanHomeCovers > 0 && cleanReports.size === PROOF_SLUGS.length) return;
    const server = await serveFaultyDist("clean");
    try {
      cleanHomeCovers = await checkHomeCovers(browser, server.origin, false);
      assert.ok(cleanHomeCovers > 0, "home rendered capture covers");
      const reports = new Map<string, CityReport>();
      for (const slug of PROOF_SLUGS) {
        const before = server.stats().logs.length;
        reports.set(slug, await openCityAndReport(browser, server.origin, slug, false));
        const jsCounts = new Map<string, number>();
        for (const l of server.stats().logs.slice(before).filter((x) => x.pathname.endsWith(".js")))
          jsCounts.set(l.pathname, (jsCounts.get(l.pathname) ?? 0) + 1);
        assert.deepEqual([...jsCounts.entries()].filter(([, c]) => c > 1), [], `${slug} clean load fetched each JS chunk once`);
      }
      assert.ok(reports.get("amsterdam")?.hasCarsChunk, "clean Amsterdam loads street-car-models");
      assert.ok((reports.get("amsterdam")?.carGlbCount ?? 0) > 0, "clean Amsterdam loads car GLBs");
      assert.ok(reports.get("amsterdam")?.hasPeopleBin, "clean Amsterdam loads people.bin");
      assert.equal(server.stats().retries, 0, "clean load makes zero retry requests");
      assertSingleModuleAddress(server.stats().logs, "clean");
      for (const [slug, report] of reports) cleanReports.set(slug, report);
    } finally {
      await server.close();
    }
  };

  test("clean baseline loads Home covers and all four worlds with zero retries and single chunk requests", {
    timeout: cityLimit(600_000),
  }, async () => { await ensureCleanBaseline(); });

  test("first-request 503 per page recovers Home covers and all four worlds without double-address modules", {
    timeout: cityLimit(600_000),
  }, async (t) => {
    await ensureCleanBaseline();
    const server = await serveFaultyDist("first-503");
    t.onTestFinished(() => server.close());
    server.resetSeen();
    const covers = await checkHomeCovers(browser, server.origin, true);
    assert.equal(covers, cleanHomeCovers, "first-503 rendered the same capture covers as clean");
    for (const slug of PROOF_SLUGS) {
      server.resetSeen();
      const before = server.stats().injected503;
      const actual = await openCityAndReport(browser, server.origin, slug, true, cleanReports.get(slug)!);
      assertMatchesClean(slug, actual, cleanReports.get(slug)!);
      assert.ok(server.stats().injected503 - before >= 10, `${slug} saw per-page first-request 503s`);
    }
    assertSingleModuleAddress(server.stats().logs, "first-503");
  });

  test("5 percent random 503 failures recover all four worlds without double-address modules", {
    timeout: cityLimit(600_000),
  }, async (t) => {
    await ensureCleanBaseline();
    const server = await serveFaultyDist("random-5", 42);
    t.onTestFinished(() => server.close());
    for (const slug of PROOF_SLUGS) {
      const actual = await openCityAndReport(browser, server.origin, slug, true, cleanReports.get(slug)!);
      assertMatchesClean(slug, actual, cleanReports.get(slug)!);
    }
    assert.ok(server.stats().injected503 > 0, "random 5% server injected at least one 503");
    assertSingleModuleAddress(server.stats().logs, "random-5");
  });

  test("a permanently broken chunk is asked for at most 8 bursts in 10 minutes of fast time", {
    timeout: cityLimit(240_000),
  }, async (t) => {
    const server = await serveFaultyDist("custom");
    t.onTestFinished(() => server.close());
    let locked = "";
    server.setFault(({ pathname }) => {
      if (locked ? pathname === locked : /\/assets\/romans-[\w-]+\.js$/.test(pathname)) { locked = pathname; return 503; }
      return null;
    });
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    try {
      await installFastClock(page);
      const society = loadSociety("rome");
      await openWithWorkspace(page, `${server.origin}canvas/?project=${society.id}&look=detailed#world`,
        { ...emptyWorkspace(), active: society.id, societies: [society] },
        { ["noopolis.view.v2." + society.id]: JSON.stringify({ view: "3d", cityVersion: 2, canvasLayout: 2, focus: society.id, selected: society.rootGroupId || society.id, outline: false, inspectorOpen: false, cityTourSeen: true, ...STREET_CAMERAS["rome"] }) },
        { "noopolis.look": "detailed" });
      await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 120_000 });
      for (let wait = 0; wait < 40 && !locked; wait++) await new Promise((done) => setTimeout(done, 200));
      assert.ok(locked, "Rome requested romans-*.js");
      for (let s = 0; s < 600; s++) {
        const fired = await page.evaluate(() => (window as unknown as { __step: (ms: number) => number }).__step(1000));
        if (fired > 0) await new Promise((done) => setTimeout(done, 20));
        else if (s % 10 === 0) await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(undefined))));
      }
      const hits = server.stats().logs.filter((l) => l.pathname === locked);
      assert.ok(hits.length >= 4 && hits.length <= 32, `expected <= 8 bursts (<= 32 requests) in 10 min, got ${hits.length}`);
      assertSingleModuleAddress(server.stats().logs, "broken-chunk");
      assert.deepEqual(pageErrors, []);
    } finally {
      await ctx.close();
    }
  });

  test("a 10-second mid-load outage heals by itself without reloading", {
    timeout: cityLimit(240_000),
  }, async (t) => {
    const server = await serveFaultyDist("custom");
    t.onTestFinished(() => server.close());
    let startedAt = 0;
    server.setFault(({ pathname, isHtml }) => {
      if (isHtml) return null;
      if (!startedAt && (pathname.includes("manifest-") || pathname.includes("/cities/amsterdam/"))) startedAt = Date.now();
      return startedAt && Date.now() - startedAt < 10_000 ? 503 : null;
    });
    const actual = await openCityAndReport(browser, server.origin, "amsterdam", true, undefined, true);
    assert.ok(startedAt > 0, "mid-load outage triggered");
    assert.ok(actual.hasCarsChunk, "Amsterdam recovered cars after 10 s outage");
    assertSingleModuleAddress(server.stats().logs, "outage-10s");
  });

  test("a tab left open over a release shows a quiet reload note on 404 and reloads on click", {
    timeout: 180_000,
  }, async (t) => {
    const server = await serveFaultyDist("stale-404");
    t.onTestFinished(() => server.close());
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    try {
      await page.goto(server.origin, { waitUntil: "load" });
      await page.locator(".our-picks .pick-card").first().waitFor({ timeout: 30_000 });
      assert.equal(server.stats().retries, 0, "clean load performs zero retries");
      server.setStale(true);
      await page.locator(".our-picks .pick-card").first().click();
      const toast = page.locator("#toast.show");
      await toast.waitFor({ timeout: 30_000 });
      assert.ok((await toast.textContent())?.includes("new version"));
      const reloadButton = toast.getByRole("button", { name: "Reload" });
      await reloadButton.waitFor();
      server.setStale(false);
      await Promise.all([page.waitForNavigation({ waitUntil: "load" }), reloadButton.click()]);
      await page.locator(".our-picks .pick-card").first().waitFor({ timeout: 30_000 });
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  });
});
