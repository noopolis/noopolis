// Browser tests for the static landing page, pre-video transfer budget, reduced-motion mode,
// the three builder entry CTA flows and redirects for legacy root builder deep links.
import assert from "node:assert/strict";
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "vitest";
import { driver, launchChrome } from "./chrome-driver.ts";

const defaultDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../website/dist");
const websiteDist = path.resolve(process.env["NOOPOLIS_WEBSITE_DIST"] ?? defaultDist);
const LANDING_TEST_PORT = 55962;

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".avif": "image/avif",
  ".webp": "image/webp",
  ".webm": "video/webm",
  ".mp4": "video/mp4",
  ".txt": "text/plain; charset=utf-8",
};

interface StaticServer {
  origin: string;
  close(): Promise<void>;
}

function serveWebsite(port = LANDING_TEST_PORT): Promise<StaticServer> {
  if (!existsSync(path.join(websiteDist, "index.html"))) {
    throw Error("Build the website first: pnpm build");
  }
  const server = createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url ?? "/", "http://site").pathname);
    let file = path.join(websiteDist, pathname);
    if (!file.startsWith(websiteDist)) return void res.writeHead(403).end();
    if (existsSync(file) && statSync(file).isDirectory()) file = path.join(file, "index.html");
    if (!existsSync(file)) return void res.writeHead(404).end();
    const size = statSync(file).size;
    const contentType = MIME[path.extname(file)] ?? "application/octet-stream";
    const range = req.headers.range;
    if (range) {
      const match = /^bytes=(\d+)-(\d*)$/.exec(range);
      if (match) {
        const start = Number(match[1]);
        const end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
        res.writeHead(206, {
          "content-type": contentType,
          "accept-ranges": "bytes",
          "content-range": `bytes ${start}-${end}/${size}`,
          "content-length": String(end - start + 1),
        });
        createReadStream(file, { start, end }).pipe(res);
        return;
      }
    }
    res.writeHead(200, { "content-type": contentType, "accept-ranges": "bytes", "content-length": String(size) });
    createReadStream(file).pipe(res);
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      const addr = server.address();
      const bound = typeof addr === "object" && addr ? addr.port : port;
      resolve({
        origin: `http://127.0.0.1:${bound}/`,
        close: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}

test(
  "landing stays under 300 KB before first video, honors reduced motion, routes CTAs and preserves legacy builder URLs",
  { skip: !driver, timeout: 90000 },
  async (t) => {
    const browser = await launchChrome();
    const site = await serveWebsite(LANDING_TEST_PORT);
    t.onTestFinished(async () => {
      await browser.close();
      await site.close();
    });

    // 1. Pre-video transfer budget & lazy video window (current + next only).
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    let sawVideo = false;
    let preVideoBytes = 0;
    const preVideoResources: { url: string; bytes: number }[] = [];
    page.on("response", async (res) => {
      const url = res.url();
      if (/\.(webm|mp4)(\?|$)/.test(url)) {
        sawVideo = true;
        return;
      }
      if (sawVideo) return;
      const body = await res.body().catch(() => Buffer.alloc(0));
      preVideoBytes += body.byteLength;
      preVideoResources.push({ url: new URL(url).pathname, bytes: body.byteLength });
    });

    await page.goto(site.origin, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => {
      const img = document.querySelector<HTMLImageElement>(".slide.is-active img");
      return Boolean(img && img.complete && img.naturalWidth > 0);
    });
    assert.ok(
      preVideoBytes < 300 * 1024,
      `Landing transfer before first clip was ${preVideoBytes} bytes (limit 307200): ${JSON.stringify(preVideoResources)}`,
    );

    // Verify dominant hero wordmark and OSM credit moved off the hero video into the page footer.
    const layoutCheck = await page.evaluate(() => {
      const wordmark = document.querySelector<HTMLElement>(".hero-wordmark");
      const stage = document.querySelector<HTMLElement>(".stage");
      const footer = document.querySelector<HTMLElement>(".page-footer");
      const osmInHero = document.querySelector(".landing .osm-credit");
      const wordmarkStyle = wordmark ? getComputedStyle(wordmark) : null;
      return {
        wordmarkText: wordmark?.textContent?.trim() ?? "",
        wordmarkFontPx: wordmarkStyle ? parseFloat(wordmarkStyle.fontSize) : 0,
        footerText: footer?.textContent?.trim() ?? "",
        osmInHero: Boolean(osmInHero),
        stageBottom: stage ? stage.getBoundingClientRect().bottom : 0,
        footerTop: footer ? footer.getBoundingClientRect().top : 0,
      };
    });
    assert.equal(layoutCheck.wordmarkText, "NOOPOLIS");
    assert.ok(layoutCheck.wordmarkFontPx >= 72, `Expected dominant hero wordmark >= 72px, got ${layoutCheck.wordmarkFontPx}px`);
    assert.equal(layoutCheck.osmInHero, false, "OSM attribution must not sit over the hero video");
    assert.match(layoutCheck.footerText, /Map data .* OpenStreetMap contributors/);
    assert.ok(
      layoutCheck.footerTop >= layoutCheck.stageBottom - 1,
      `Footer top (${layoutCheck.footerTop}) must sit below stage bottom (${layoutCheck.stageBottom})`,
    );

    // Wait for slideshow videos to attach and confirm only active + next clips mount.
    await page.locator(".slide.is-active video").waitFor({ state: "attached", timeout: 10000 });
    const mountedVideos = await page.locator("video").count();
    assert.ok(mountedVideos >= 1 && mountedVideos <= 2, `Expected 1 or 2 videos loaded, got ${mountedVideos}`);

    // 2. Three CTA buttons land in the right builder flows.
    await page.getByRole("link", { name: "Create a sim" }).click();
    await page.waitForURL(/\/builder\/\?start=society/);
    await page.locator("#blank-project.v34-stage-root").waitFor();
    assert.equal((await page.locator("#starter-title").textContent())?.trim(), "Amsterdam");
    const previewBox = await page.locator(".v34-stage-bg").boundingBox();
    assert.ok(previewBox && previewBox.width >= 900 && previewBox.height >= 500, "Scene large preview must fill the stage");
    await page.locator(".v34-filmstrip").waitFor({ state: "visible" });
    assert.ok((await page.locator(".v34-strip-item").count()) >= 4, "Scene filmstrip must list selectable worlds");
    assert.equal(await page.locator(".v34-start-cta").count(), 1, "Scene must show exactly one Start CTA");
    await page.locator(".v34-start-cta").waitFor({ state: "visible" });
    assert.equal(await page.getByRole("button", { name: /Review setup/ }).count(), 0, "legacy wizard Review step must stay absent");
    assert.equal(await page.locator(".v34-switcher").count(), 0, "design-study switcher must stay absent");

    await page.goto(site.origin, { waitUntil: "domcontentloaded" });
    await page.getByRole("link", { name: "Use a preset" }).click();
    await page.waitForURL(/\/builder\/\?start=presets/);
    await page.locator(".starter-presets").waitFor();
    assert.equal((await page.locator("#starter-title").textContent())?.trim(), "Choose a preset");

    await page.goto(site.origin, { waitUntil: "domcontentloaded" });
    await page.getByRole("link", { name: "Open a folder" }).click();
    await page.waitForURL(/\/builder\/\?start=folder/);
    await page.locator("#open-folder-panel").waitFor();
    assert.equal((await page.locator("#starter-title").textContent())?.trim(), "Open a folder");
    await page.getByRole("button", { name: "Choose a folder" }).waitFor();

    // 3. Old builder deep links keep working via static redirects.
    await page.goto(`${site.origin}library/`, { waitUntil: "domcontentloaded" });
    await page.waitForURL(/\/builder\/library/);
    await page.locator("#library-sidebar").waitFor();

    await page.goto(`${site.origin}about/`, { waitUntil: "domcontentloaded" });
    await page.waitForURL(/\/builder\/about/);
    assert.equal((await page.locator("#about-title").textContent())?.trim(), "About Noopolis");

    await page.goto(`${site.origin}people.html`, { waitUntil: "domcontentloaded" });
    await page.waitForURL(/\/builder\//);

    await page.goto(`${site.origin}#presets`, { waitUntil: "domcontentloaded" });
    await page.waitForURL(/\/builder\/library/);
    await page.locator("#library-sidebar").waitFor();

    await page.close();

    // 4. prefers-reduced-motion shows stills only and requests zero video files.
    const reducedPage = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
    const videoRequests: string[] = [];
    reducedPage.on("request", (req) => {
      if (/\.(webm|mp4)(\?|$)/.test(req.url())) videoRequests.push(req.url());
    });
    await reducedPage.goto(site.origin, { waitUntil: "load" });
    await reducedPage.locator('[data-slide-select="1"]').click();
    await reducedPage.waitForFunction(() => document.querySelector('[data-scene-city]')?.textContent === "Paris");
    assert.equal(await reducedPage.locator("video").count(), 0);
    assert.deepEqual(videoRequests, []);
    await reducedPage.close();

    assert.deepEqual(errors, [], `Page errors: ${errors.join("; ")}`);
  },
);
