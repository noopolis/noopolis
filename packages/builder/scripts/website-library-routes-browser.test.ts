// Strict no-fallback static server tests for /builder/library/<category>, /favicon.svg and Governance bookmarks.
import assert from "node:assert/strict";
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "vitest";
import { categories } from "@noopolis/builder/presets";
import { driver, launchChrome } from "./chrome-driver.ts";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const websiteDist = process.env.NOOPOLIS_WEBSITE_DIST
  ? path.resolve(process.env.NOOPOLIS_WEBSITE_DIST)
  : path.join(repoRoot, "website/dist");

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

// Strict static host like GitHub Pages: directory without trailing slash redirects 301, missing files return 404.
function serveStaticNoFallback(root: string): Promise<StaticServer> {
  if (!existsSync(path.join(root, "index.html"))) {
    throw Error(`Build the website first (missing ${path.join(root, "index.html")}).`);
  }
  const server = createServer((req, res) => {
    const parsed = new URL(req.url ?? "/", "http://site");
    const pathname = decodeURIComponent(parsed.pathname);
    let file = path.join(root, pathname);
    if (!file.startsWith(root)) return void res.writeHead(403).end();
    if (existsSync(file) && statSync(file).isDirectory()) {
      if (!pathname.endsWith("/")) {
        res.writeHead(301, { location: pathname + "/" + parsed.search }).end();
        return;
      }
      file = path.join(file, "index.html");
    }
    if (!existsSync(file) || !statSync(file).isFile()) return void res.writeHead(404).end();
    const size = statSync(file).size;
    const contentType = MIME[path.extname(file)] ?? "application/octet-stream";
    res.writeHead(200, { "content-type": contentType, "content-length": String(size) });
    createReadStream(file).pipe(res);
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      resolve({
        origin: `http://127.0.0.1:${port}`,
        close: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}

test(
  "static site serves all library categories, favicon.svg and governance bookmarks without SPA fallback",
  { skip: !driver, timeout: 90000 },
  async (t) => {
    const site = await serveStaticNoFallback(websiteDist);
    const browser = await launchChrome();
    t.onTestFinished(async () => {
      await browser.close();
      await site.close();
    });

    // 1. Direct HTTP checks: all 11 categories, rooted assets, 404 on invalid paths, favicon, governance redirects.
    const categoryIds = categories.map(([id]) => id);
    for (const id of categoryIds) {
      const bare = await fetch(`${site.origin}/builder/library/${id}?tabCheck=1`, { redirect: "manual" });
      assert.equal(bare.status, 301, `Expected 301 canonical directory redirect for /builder/library/${id}`);
      assert.equal(bare.headers.get("location"), `/builder/library/${id}/?tabCheck=1`);

      const pageRes = await fetch(`${site.origin}/builder/library/${id}/`, { redirect: "manual" });
      assert.equal(pageRes.status, 200, `Expected 200 for /builder/library/${id}/`);
      const html = await pageRes.text();
      assert.match(html, /src="\/builder\/assets\/index-[^"]+\.js"/);
      assert.doesNotMatch(html, /"\.\.?\/assets\//);
    }

    for (const bad of ["/builder/library/does-not-exist", "/builder/library/does-not-exist/", "/api/status", "/auth/callback"]) {
      const res = await fetch(`${site.origin}${bad}`, { redirect: "manual" });
      assert.equal(res.status, 404, `Expected 404 for ${bad}`);
    }

    const faviconRes = await fetch(`${site.origin}/favicon.svg`, { redirect: "manual" });
    assert.equal(faviconRes.status, 200);
    assert.match(faviconRes.headers.get("content-type") ?? "", /image\/svg\+xml/);
    const expectedMark = readFileSync(path.join(repoRoot, "packages/builder/src/assets/noopolis-mark.svg"), "utf8");
    assert.equal(await faviconRes.text(), expectedMark);

    for (const [route, target] of [
      ["/constitution", "https://governance.noopolis.ai/constitution"],
      ["/proposals", "https://governance.noopolis.ai/proposals"],
    ] as const) {
      const bare = await fetch(`${site.origin}${route}?token=secret`, { redirect: "manual" });
      assert.equal(bare.status, 301);
      const slash = await fetch(`${site.origin}${route}/?token=secret`, { redirect: "manual" });
      assert.equal(slash.status, 200);
      const html = await slash.text();
      assert.ok(html.includes(`content="0;url=${target}"`));
      assert.ok(html.includes(`<a href="${target}"`));
      assert.ok(html.includes(`location.replace(${JSON.stringify(target)})`));
      assert.equal(html.includes("location.search"), false);
      assert.equal(html.includes("secret"), false);
    }

    // 2. Desktop and phone headless browser verification: direct open, query/hash, refresh, history navigation, favicon.
    for (const viewport of [
      { name: "desktop", width: 1440, height: 900 },
      { name: "phone", width: 390, height: 844 },
    ]) {
      const page = await browser.newPage({ viewport: { width: viewport.width, height: viewport.height } });
      const errors: string[] = [];
      const failedUrls: string[] = [];
      page.on("pageerror", (err) => errors.push(`${viewport.name}: ${err.message}`));
      page.on("response", (res) => {
        if (res.status() >= 400 && res.url().startsWith(site.origin)) {
          failedUrls.push(`${viewport.name}: ${res.status()} ${new URL(res.url()).pathname}`);
        }
      });

      // Direct open /builder/library/teams with query + hash preserved.
      await page.goto(`${site.origin}/builder/library/teams?debug=0#keep`, { waitUntil: "domcontentloaded" });
      await page.locator("#library-sidebar").waitFor();
      await page.waitForFunction(() => location.pathname.endsWith("/builder/library/teams"));
      assert.equal(await page.evaluate(() => location.search + location.hash), "?debug=0#keep");
      await page.waitForFunction(() => document.querySelector(".library-search input")?.getAttribute("aria-label") === "Search teams");

      // Refresh preserves Teams selection and URL.
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.locator("#library-sidebar").waitFor();
      await page.waitForFunction(() => document.querySelector(".library-search input")?.getAttribute("aria-label") === "Search teams");

      // Navigate directly to /builder/library/bodies, verify Bodies tab, then reload, then history Back/Forward.
      await page.goto(`${site.origin}/builder/library/bodies`, { waitUntil: "domcontentloaded" });
      await page.locator("#library-sidebar").waitFor();
      await page.waitForFunction(() => document.querySelector(".library-search input")?.getAttribute("aria-label") === "Search bodies");

      await page.reload({ waitUntil: "domcontentloaded" });
      await page.locator("#library-sidebar").waitFor();
      await page.waitForFunction(() => document.querySelector(".library-search input")?.getAttribute("aria-label") === "Search bodies");

      await page.goBack({ waitUntil: "domcontentloaded" });
      await page.locator("#library-sidebar").waitFor();
      await page.waitForFunction(() => location.pathname.endsWith("/builder/library/teams"));
      await page.waitForFunction(() => document.querySelector(".library-search input")?.getAttribute("aria-label") === "Search teams");

      await page.goForward({ waitUntil: "domcontentloaded" });
      await page.locator("#library-sidebar").waitFor();
      await page.waitForFunction(() => location.pathname.endsWith("/builder/library/bodies"));
      await page.waitForFunction(() => document.querySelector(".library-search input")?.getAttribute("aria-label") === "Search bodies");

      // Verify docs/blog/notices load /favicon.svg without 404.
      for (const route of ["/docs/", "/blog/", "/notices/"]) {
        await page.goto(`${site.origin}${route}`, { waitUntil: "load" });
      }

      assert.deepEqual(failedUrls, [], `Unexpected HTTP >= 400 responses: ${failedUrls.join("; ")}`);
      assert.deepEqual(errors, [], `Page errors: ${errors.join("; ")}`);
      await page.close();
    }
  },
);
