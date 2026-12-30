// Proves transient 503 failures (first request of every file, and 5% random) recover cleanly across Home covers,
// Amsterdam, Berlin, Rome and the Covid flat with zero page/app errors, stale 404 tabs show a quiet reload note,
// and clean loads make zero retry requests.
import assert from "node:assert/strict";
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { emptyWorkspace, validateSociety, type Society } from "@noopolis/model";
import type { Browser } from "playwright-core";
import { test } from "vitest";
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

async function openCityAndVerify(browser: Browser, origin: string, slug: string, allow503Log: boolean): Promise<void> {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const pageErrors: string[] = [];
  const appConsoleErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    if (allow503Log && isBrowserResourceError(text)) return;
    appConsoleErrors.push(text);
  });
  try {
    const society = loadSociety(slug);
    await openWithWorkspace(
      page,
      `${origin}canvas/?project=${society.id}#world`,
      { ...emptyWorkspace(), active: society.id, societies: [society] },
      {},
      { "noopolis.look.v1": "detailed" },
    );
    await page.locator('.orbit-pane[data-world-layer="meshes"]').waitFor({ timeout: 120_000 });
    await page.locator(".orbit-pane[data-live-tick]").waitFor({ timeout: 120_000 });
    await page.waitForFunction(
      () => Number(document.querySelector<HTMLElement>(".orbit-pane")?.dataset["liveTick"]) >= 2,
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
    }
    assert.deepEqual(pageErrors, [], `${slug} pageerrors`);
    assert.deepEqual(appConsoleErrors, [], `${slug} console errors`);
  } finally {
    await page.close();
  }
}

test("first-request 503 on every file still loads Home covers, Amsterdam, Berlin, Rome and Covid flat with zero errors", {
  skip: !driver, timeout: cityLimit(600_000),
}, async (t) => {
  const browser = await launchChrome();
  const server = await serveFaultyDist("first-503");
  t.onTestFinished(async () => { await browser.close(); await server.close(); });

  // Home cover images retry once and all render loaded.
  const home = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const homePageErrors: string[] = [];
  const homeAppErrors: string[] = [];
  home.on("pageerror", (error) => homePageErrors.push(error.message));
  home.on("console", (msg) => {
    if (msg.type() === "error" && !isBrowserResourceError(msg.text())) homeAppErrors.push(msg.text());
  });
  try {
    await home.goto(server.origin, { waitUntil: "domcontentloaded" });
    await home.locator(".our-picks img").first().waitFor({ timeout: 60_000 });
    await home.waitForFunction(
      () => {
        const imgs = Array.from(document.querySelectorAll<HTMLImageElement>(".our-picks img"));
        return imgs.length > 0 && imgs.every((img) => img.complete && img.naturalWidth > 0);
      },
      undefined,
      { timeout: 60_000 },
    );
    assert.deepEqual(homePageErrors, []);
    assert.deepEqual(homeAppErrors, []);
  } finally {
    await home.close();
  }

  for (const slug of ["amsterdam", "berlin", "rome", "scene-covid-couple"]) {
    await openCityAndVerify(browser, server.origin, slug, true);
  }
  const stats = server.stats();
  assert.ok(stats.injected503 >= 20, `expected many first-request 503s, saw ${stats.injected503}`);
  assert.ok(stats.retries >= 20, `expected retries for 503s, saw ${stats.retries}`);
});

test("5 percent random 503 failures still load Amsterdam, Berlin, Rome and Covid flat with zero errors", {
  skip: !driver, timeout: cityLimit(600_000),
}, async (t) => {
  const browser = await launchChrome();
  const server = await serveFaultyDist("random-5", 42);
  t.onTestFinished(async () => { await browser.close(); await server.close(); });
  for (const slug of ["amsterdam", "berlin", "rome", "scene-covid-couple"]) {
    await openCityAndVerify(browser, server.origin, slug, true);
  }
  assert.ok(server.stats().injected503 > 0, "random 5% server injected at least one 503");
});

test("a tab left open over a release shows a quiet reload note on 404, and clean loads trigger zero retries", {
  skip: !driver, timeout: 180_000,
}, async (t) => {
  const browser = await launchChrome();
  const server = await serveFaultyDist("stale-404");
  t.onTestFinished(async () => { await browser.close(); await server.close(); });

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
    await toast.getByRole("button", { name: "Reload" }).waitFor();
  } finally {
    await page.close();
  }
});
