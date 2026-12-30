// Proves transient 503 failures (first request of every file, and 5% random) recover cleanly across Home covers,
// Amsterdam, Berlin, Rome and the Covid flat with the same layers and pictures as clean loads and zero page/app
// errors, stale 404 tabs show a quiet reload note, and clean loads make zero retry requests.
import assert from "node:assert/strict";
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { emptyWorkspace, validateSociety, type Society } from "@noopolis/model";
import type { Browser } from "playwright-core";
import { beforeAll, describe, test } from "vitest";
import { registryDocument } from "../src/simulation/catalog/index.ts";
import { cityLimit, driver, launchChrome } from "./chrome-driver.ts";
import { openPlaceFinder } from "./place-finder-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

const dist = process.env["NOOPOLIS_DIST"]
  ? path.resolve(process.env["NOOPOLIS_DIST"]) + path.sep
  : fileURLToPath(new URL("../dist/", import.meta.url));
const mime: Record<string, string> = {
  ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".avif": "image/avif", ".webp": "image/webp", ".woff2": "font/woff2", ".svg": "image/svg+xml",
  ".txt": "text/plain", ".glb": "model/gltf-binary", ".bin": "application/octet-stream", ".ktx2": "image/ktx2",
};

type FaultMode = "clean" | "first-503" | "random-5" | "stale-404";

interface FaultServer {
  origin: string;
  setStale(on: boolean): void;
  stats(): { total: number; retries: number; injected503: number; okPaths: Set<string> };
  close(): Promise<void>;
}

interface CityReport {
  dressing: string;
  drawnCharacters: number;
  hasCarsChunk: boolean;
  carGlbCount: number;
  hasPeopleBin: boolean;
  characterFiles: string[];
}

const CAR_GLB_RE = /\/(?:hatch|estate|suv|van|saloon|box-city|pickup)-[\w-]+\.glb$/;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function serveFaultyDist(mode: FaultMode, seed = 20261230): Promise<FaultServer> {
  if (!existsSync(path.join(dist, "index.html"))) throw Error("Build the builder first: pnpm build");
  const seen = new Map<string, number>();
  const okPaths = new Set<string>();
  const nextRand = mulberry32(seed);
  let total = 0, retries = 0, injected503 = 0, stale = false;

  const server = createServer((req, res) => {
    const parsed = new URL(req.url ?? "/", "http://site");
    const pathname = decodeURIComponent(parsed.pathname);
    let file = path.join(dist, pathname);
    if (!file.startsWith(dist)) return void res.writeHead(403).end();
    if (existsSync(file) && statSync(file).isDirectory()) file = path.join(file, "index.html");
    if (!existsSync(file)) return void res.writeHead(404).end();

    total++;
    if (parsed.searchParams.has("_r")) retries++;
    const isHtml = path.extname(file) === ".html";
    const count = (seen.get(pathname) ?? 0) + 1;
    seen.set(pathname, count);

    if (mode === "stale-404" && stale && !isHtml && pathname.includes("/assets/")) {
      res.writeHead(404, { "content-type": "text/plain" }).end("stale");
      return;
    }
    if (!isHtml && mode === "first-503" && count === 1) {
      injected503++;
      res.writeHead(503, { "content-type": "text/plain" }).end("transient");
      return;
    }
    if (!isHtml && mode === "random-5" && nextRand() < 0.05) {
      injected503++;
      res.writeHead(503, { "content-type": "text/plain" }).end("random-503");
      return;
    }
    okPaths.add(pathname);
    res.writeHead(200, { "content-type": mime[path.extname(file)] ?? "application/octet-stream" });
    if (req.method === "HEAD") return void res.end();
    createReadStream(file).pipe(res);
  });

  return new Promise((done) => server.listen(0, "127.0.0.1", () => {
    const addr = server.address();
    const port = typeof addr === "object" && addr ? addr.port : 0;
    done({
      origin: `http://127.0.0.1:${port}/`,
      setStale(on: boolean) { stale = on; },
      stats: () => ({ total, retries, injected503, okPaths: new Set(okPaths) }),
      close: () => new Promise((closed) => server.close(() => closed())),
    });
  }));
}

function isBrowserResourceError(text: string): boolean {
  return text.startsWith("Failed to load resource: the server responded with a status of 503");
}

function loadSociety(slug: string): Society {
  const society = validateSociety(registryDocument(`society/${slug}`));
  if (slug === "scene-covid-couple") society.liveSession = { ...society.liveSession, startMinute: 9 * 60 + 30 };
  return society;
}

async function checkHomeCovers(browser: Browser, origin: string, allow503Log: boolean): Promise<number> {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const pageErrors: string[] = [];
  const appErrors: string[] = [];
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
        if (covers.length === 0) return false;
        return covers.every((cover) => {
          const img = cover.querySelector<HTMLImageElement>("img");
          return cover.classList.contains("is-capture") && !!img && img.complete && img.naturalWidth > 0;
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
    await page.close();
  }
}

const STREET_CAMERAS: Partial<Record<string, Record<string, unknown>>> = {
  amsterdam: { cityAnchor: [-185, 0, -45], orbitPan: { x: 0, y: 0 }, yaw: 0.6, tilt: 0.42, zoom: 12 },
};

async function aimAtStreetCar(page: Awaited<ReturnType<Browser["newPage"]>>): Promise<void> {
  const carAt = await page.evaluate(() => {
    const detail: { items: Array<{ mode?: string; at?: number[] }> } = { items: [] };
    window.dispatchEvent(new CustomEvent("noopolis:capture-traffic", { detail }));
    const car = detail.items.find((item) => item.mode === "car" && Array.isArray(item.at) && item.at.length >= 3);
    return car?.at ?? null;
  });
  const [tx, , tz] = carAt ?? [-185, 0, -45];
  const x = tx! + 10, z = tz! + 10;
  await page.evaluate((pose) => {
    window.dispatchEvent(new CustomEvent("noopolis:camera-pose", { detail: pose }));
  }, { cityAnchor: [x, 2.3, z], yaw: Math.atan2(x - tx!, z - tz!), tilt: 0.2, zoom: 19, captureFov: 55, orbitPan: { x: 0, y: 0 } });
}

async function openCityAndReport(
  browser: Browser,
  origin: string,
  slug: string,
  allow503Log: boolean,
  expected?: CityReport,
): Promise<CityReport> {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const pageErrors: string[] = [];
  const appConsoleErrors: string[] = [];
  const okPaths = new Set<string>();
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    if (allow503Log && isBrowserResourceError(text)) return;
    appConsoleErrors.push(text);
  });
  page.on("response", (res) => {
    if (res.status() === 200) okPaths.add(new URL(res.url()).pathname);
  });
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
    await page.waitForFunction(
      () => {
        const pane = document.querySelector<HTMLElement>(".orbit-pane");
        if (!pane) return false;
        const pending = pane.dataset["mapTilesPending"];
        return pending === undefined || Number(pending) === 0;
      },
      undefined,
      { timeout: 120_000 },
    );
    if (slug === "scene-covid-couple") {
      await openPlaceFinder(page);
      await page.getByRole("combobox", { name: "Search places, agents and vehicles" }).fill("Mara");
      await page.locator(".place-finder-result[data-type='agent'][data-place-id='mara']").click();
      await page.waitForFunction(
        () => Number(document.querySelector<HTMLElement>(".orbit-pane")?.dataset["drawnCharacters"]) >= 2,
        undefined,
        { timeout: 120_000 },
      );
    } else {
      if (slug === "amsterdam") await aimAtStreetCar(page);
      const needCars = expected ? expected.hasCarsChunk : slug === "amsterdam";
      const needCarGlbs = expected ? expected.carGlbCount > 0 : slug === "amsterdam";
      const needPeople = expected ? expected.hasPeopleBin : slug === "amsterdam" || slug === "berlin";
      const deadline = Date.now() + (expected ? 60_000 : 20_000);
      while (Date.now() < deadline) {
        const paths = [...okPaths];
        const carsOk = !needCars || paths.some((p) => p.includes("street-car-models"));
        const carGlbsOk = !needCarGlbs || paths.some((p) => CAR_GLB_RE.test(p));
        const peopleOk = !needPeople || paths.some((p) => /\/people-[\w-]+\.bin$|\/people\.bin$/.test(p));
        if (carsOk && carGlbsOk && peopleOk) break;
        await new Promise((done) => setTimeout(done, 250));
      }
    }
    const dataset = await page.locator(".orbit-pane").evaluate((el) => {
      const d = (el as HTMLElement).dataset;
      return {
        dressing: d["dressing"] ?? "",
        drawnCharacters: Number(d["drawnCharacters"] ?? 0),
      };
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
    await page.close();
  }
}

function assertMatchesClean(slug: string, actual: CityReport, baseline: CityReport): void {
  assert.equal(actual.dressing, baseline.dressing, `${slug} dressing matches clean`);
  assert.equal(actual.hasCarsChunk, baseline.hasCarsChunk, `${slug} street-car-models chunk matches clean`);
  assert.equal(actual.hasPeopleBin, baseline.hasPeopleBin, `${slug} people.bin matches clean`);
  if (baseline.carGlbCount > 0) {
    assert.ok(actual.carGlbCount > 0, `${slug} loaded car GLBs (baseline ${baseline.carGlbCount})`);
  }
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
      for (const slug of PROOF_SLUGS) reports.set(slug, await openCityAndReport(browser, server.origin, slug, false));
      assert.ok(reports.get("amsterdam")?.hasCarsChunk, "clean Amsterdam loads street-car-models");
      assert.ok((reports.get("amsterdam")?.carGlbCount ?? 0) > 0, "clean Amsterdam loads car GLBs");
      assert.ok(reports.get("amsterdam")?.hasPeopleBin, "clean Amsterdam loads people.bin");
      assert.equal(server.stats().retries, 0, "clean load makes zero retry requests");
      for (const [slug, report] of reports) cleanReports.set(slug, report);
    } finally {
      await server.close();
    }
  };

  test("clean baseline loads Home covers and all four worlds with zero retries and zero errors", {
    timeout: cityLimit(600_000),
  }, async () => {
    await ensureCleanBaseline();
  });

  test("first-request 503 on every file still loads Home covers and all four worlds with the same layers and zero errors", {
    timeout: cityLimit(600_000),
  }, async (t) => {
    await ensureCleanBaseline();
    const server = await serveFaultyDist("first-503");
    t.onTestFinished(() => server.close());
    const covers = await checkHomeCovers(browser, server.origin, true);
    assert.equal(covers, cleanHomeCovers, "first-503 rendered the same capture covers as clean");
    for (const slug of PROOF_SLUGS) {
      const baseline = cleanReports.get(slug)!;
      const actual = await openCityAndReport(browser, server.origin, slug, true, baseline);
      assertMatchesClean(slug, actual, baseline);
    }
    const stats = server.stats();
    assert.ok(stats.injected503 >= 20, `expected many first-request 503s, saw ${stats.injected503}`);
    assert.ok(stats.retries >= 20, `expected retries for 503s, saw ${stats.retries}`);
  });

  test("5 percent random 503 failures still load all four worlds with the same layers and zero errors", {
    timeout: cityLimit(600_000),
  }, async (t) => {
    await ensureCleanBaseline();
    const server = await serveFaultyDist("random-5", 42);
    t.onTestFinished(() => server.close());
    for (const slug of PROOF_SLUGS) {
      const baseline = cleanReports.get(slug)!;
      const actual = await openCityAndReport(browser, server.origin, slug, true, baseline);
      assertMatchesClean(slug, actual, baseline);
    }
    assert.ok(server.stats().injected503 > 0, "random 5% server injected at least one 503");
  });

  test("a tab left open over a release shows a quiet reload note on 404 and reloads on click", {
    timeout: 180_000,
  }, async (t) => {
    const server = await serveFaultyDist("stale-404");
    t.onTestFinished(() => server.close());
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    try {
      await page.goto(server.origin, { waitUntil: "load" });
      await page.locator(".our-picks .pick-card").first().waitFor({ timeout: 30_000 });
      assert.equal(server.stats().retries, 0, "clean load performs zero retries");
      assert.deepEqual(errors, []);

      // Simulate a release replacing hashed chunks while this tab stayed open.
      server.setStale(true);
      await page.locator(".our-picks .pick-card").first().click();
      const toast = page.locator("#toast.show");
      await toast.waitFor({ timeout: 30_000 });
      const text = await toast.textContent();
      assert.ok(text?.includes("new version"), `expected reload note, got: ${text}`);
      const reloadButton = toast.getByRole("button", { name: "Reload" });
      await reloadButton.waitFor();

      // Clicking Reload recovers cleanly once the new release serves assets.
      server.setStale(false);
      await Promise.all([page.waitForNavigation({ waitUntil: "load" }), reloadButton.click()]);
      await page.locator(".our-picks .pick-card").first().waitFor({ timeout: 30_000 });
      assert.deepEqual(errors, []);
    } finally {
      await page.close();
    }
  });
});
