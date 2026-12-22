// Browser tests for landing slideshow transitions: continuous dissolves, rapid switching,
// slow network, wrap, per-slide dissolve timing, pause/resume, tab visibility and HTTP video failures.
import assert from "node:assert/strict";
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";
import { test } from "vitest";
import { driver, launchChrome } from "./chrome-driver.ts";

const defaultDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../website/dist");
const websiteDist = path.resolve(process.env.NOOPOLIS_WEBSITE_DIST ?? defaultDist);

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".woff2": "font/woff2",
  ".avif": "image/avif", ".webp": "image/webp", ".webm": "video/webm", ".mp4": "video/mp4", ".txt": "text/plain; charset=utf-8",
};
interface RequestRule { delayMs?: number; fail?: boolean; }
interface TestServer { origin: string; setRule(fn: (pathname: string) => RequestRule): void; setHtmlTransform(fn: ((html: string) => string) | null): void; close(): Promise<void>; }

function serveLandingSite(): Promise<TestServer> {
  if (!existsSync(path.join(websiteDist, "index.html"))) {
    throw Error(`Build the website first (missing ${websiteDist}/index.html)`);
  }
  let ruleFn: (pathname: string) => RequestRule = () => ({});
  let htmlTransform: ((html: string) => string) | null = null;
  const server = createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url ?? "/", "http://site").pathname);
    let file = path.join(websiteDist, pathname);
    if (!file.startsWith(websiteDist)) return void res.writeHead(403).end();
    if (existsSync(file) && statSync(file).isDirectory()) file = path.join(file, "index.html");
    if (!existsSync(file)) return void res.writeHead(404).end();
    const rule = ruleFn(pathname);

    const send = (): void => {
      if (rule.fail) {
        res.writeHead(404, { "content-type": "text/plain" });
        res.end("simulated failure");
        return;
      }
      if (htmlTransform && file.endsWith("index.html")) {
        const body = Buffer.from(htmlTransform(readFileSync(file, "utf8")), "utf8");
        res.writeHead(200, { "content-type": "text/html; charset=utf-8", "content-length": String(body.byteLength) });
        res.end(body);
        return;
      }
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
    };
    if (rule.delayMs && rule.delayMs > 0) setTimeout(send, rule.delayMs);
    else send();
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      resolve({
        origin: `http://127.0.0.1:${port}/`,
        setRule: (fn) => { ruleFn = fn; },
        setHtmlTransform: (fn) => { htmlTransform = fn; },
        close: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}

function stageBackgroundRatio(pngBuf: Buffer): number {
  let offset = 8;
  let width = 0;
  let height = 0;
  let colorType = 6;
  const idat: Buffer[] = [];
  while (offset < pngBuf.length) {
    const len = pngBuf.readUInt32BE(offset);
    const type = pngBuf.subarray(offset + 4, offset + 8).toString("ascii");
    const data = pngBuf.subarray(offset + 8, offset + 8 + len);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      colorType = data[9] ?? 6;
    } else if (type === "IDAT") {
      idat.push(data);
    } else if (type === "IEND") {
      break;
    }
    offset += 12 + len;
  }
  const bpp = colorType === 6 ? 4 : 3;
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * bpp;
  const pixels = new Uint8Array(width * height * bpp);
  let inPos = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[inPos++] ?? 0;
    const rowStart = y * stride;
    for (let x = 0; x < stride; x++) {
      const val = raw[inPos++] ?? 0;
      const a = x >= bpp ? pixels[rowStart + x - bpp]! : 0;
      const b = y > 0 ? pixels[rowStart - stride + x]! : 0;
      const c = x >= bpp && y > 0 ? pixels[rowStart - stride + x - bpp]! : 0;
      let recon = val;
      if (filter === 1) recon = (val + a) & 0xff;
      else if (filter === 2) recon = (val + b) & 0xff;
      else if (filter === 3) recon = (val + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        recon = (val + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 0xff;
      }
      pixels[rowStart + x] = recon;
    }
  }
  let bgMatch = 0;
  let count = 0;
  for (let y = Math.floor(height * 0.22); y < Math.floor(height * 0.52); y += 2) {
    for (let x = Math.floor(width * 0.35); x < Math.floor(width * 0.85); x += 2) {
      const idx = (y * width + x) * bpp;
      const r = pixels[idx]!;
      const g = pixels[idx + 1]!;
      const b = pixels[idx + 2]!;
      if (Math.abs(r - 18) <= 6 && Math.abs(g - 19) <= 6 && Math.abs(b - 24) <= 6) bgMatch++;
      count++;
    }
  }
  return count > 0 ? bgMatch / count : 0;
}

test(
  "landing transitions stay continuous across manual switches, rapid clicks, slow network, wrap, failed video and controls",
  { skip: !driver, timeout: 90_000 },
  async (t) => {
    const browser = await launchChrome();
    const site = await serveLandingSite();
    t.onTestFinished(async () => {
      await browser.close();
      await site.close();
    });

    for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage({ viewport });
      const errors: string[] = [];
      page.on("pageerror", (err) => errors.push(err.message));

      await page.goto(site.origin, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => {
        const img = document.querySelector<HTMLImageElement>(".slide.is-active img");
        return Boolean(img && img.complete && img.naturalWidth > 0);
      });
      await page.locator(".slide.is-active video.is-ready").waitFor({ state: "attached", timeout: 10_000 });

      const indexOfSlide = async (id: string): Promise<number> => {
        const idx = await page.evaluate((target) => {
          return Array.from(document.querySelectorAll<HTMLElement>("[data-slide-id]"))
            .findIndex((el) => el.dataset["slideId"] === target);
        }, id);
        assert.ok(idx >= 0, `Slide ${id} not found`);
        return idx;
      };
      const clickSlide = async (id: string): Promise<number> => {
        const idx = await indexOfSlide(id);
        await page.locator(`[data-slide-select="${idx}"]`).click();
        return idx;
      };

      // 1. Outgoing slide stays opaque underneath while incoming slide dissolves in on top (no darkness dip).
      await clickSlide("new-york-midtown");
      await page.locator('.slide.is-active[data-slide-id="new-york-midtown"]').waitFor({ state: "attached" });
      const midDissolve = await page.evaluate(() => {
        const active = document.querySelector<HTMLElement>(".slide.is-active");
        const under = document.querySelector<HTMLElement>(".slide.is-under");
        return {
          activeId: active?.dataset["slideId"],
          videos: document.querySelectorAll("video").length,
          slideDissolve: active?.style.getPropertyValue("--slide-dissolve") ?? "",
          underOpacity: under ? Number.parseFloat(getComputedStyle(under).opacity) : null,
          activeZ: active ? Number(getComputedStyle(active).zIndex) : 0,
          underZ: under ? Number(getComputedStyle(under).zIndex) : 0,
        };
      });
      assert.equal(midDissolve.activeId, "new-york-midtown");
      assert.ok(midDissolve.videos <= 2, "Do not preload a third video over a dissolve");
      assert.match(midDissolve.slideDissolve, /^\d+ms$/, "Incoming slide must apply outgoing slide dissolve duration");
      const nyFocus = await page.evaluate(() => {
        const el = document.querySelector<HTMLElement>('[data-slide-id="new-york-midtown"]');
        const img = el?.querySelector<HTMLImageElement>("img");
        const vid = el?.querySelector<HTMLVideoElement>("video");
        return {
          imgPos: img ? getComputedStyle(img).objectPosition : null,
          vidPos: vid ? getComputedStyle(vid).objectPosition : null,
        };
      });
      const expectedNyPos = viewport.height > viewport.width ? "38% 50%" : "50% 50%";
      assert.equal(nyFocus.imgPos, expectedNyPos, "New York poster object-position must match viewport orientation");
      if (nyFocus.vidPos) assert.equal(nyFocus.vidPos, expectedNyPos, "New York video object-position must match poster");
      if (midDissolve.underOpacity !== null) {
        assert.ok(midDissolve.underOpacity >= 0.99, `Outgoing slide dipped to opacity ${midDissolve.underOpacity}`);
        assert.ok(midDissolve.activeZ > midDissolve.underZ, "Incoming slide must composite above outgoing slide");
      }

      // Wait for settle before testing rapid switches.
      await page.waitForFunction(() => document.querySelectorAll(".slide.is-under, .slide.is-fading-out").length === 0);

      // 2. Rapid switching never flashes the dark #121318 stage background.
      let maxBg = 0;
      for (const id of ["berlin-tv-tower", "tokyo-marunouchi", "berlin-reichstag", "amsterdam-canals"]) {
        await clickSlide(id);
        const shot = await page.screenshot({ type: "png" });
        maxBg = Math.max(maxBg, stageBackgroundRatio(shot));
      }
      await page.locator('.slide.is-active[data-city="Amsterdam"]').waitFor({ state: "attached" });
      await page.waitForFunction(() => document.querySelectorAll(".slide.is-under, .slide.is-fading-out").length === 0);
      assert.ok(maxBg < 0.15, `Rapid switching flashed dark stage background (${(maxBg * 100).toFixed(1)}%)`);

      // 3. Slow network waits for incoming media before starting dissolve (no black flash).
      site.setRule((p) => (/\.(webm|mp4|avif|webp)$/.test(p) ? { delayMs: 700 } : {}));
      await clickSlide("athens-acropolis");
      const slowMidShot = await page.screenshot({ type: "png" });
      assert.ok(stageBackgroundRatio(slowMidShot) < 0.15, "Slow network exposed stage background before poster decoded");
      await page.locator('.slide.is-active[data-city="Classical Athens"]').waitFor({ state: "attached" });
      site.setRule(() => ({}));
      await page.waitForFunction(() => document.querySelectorAll(".slide.is-under, .slide.is-fading-out").length === 0);

      // 4. Failed video (HTTP 404) falls back cleanly to poster without errors or stuck video element.
      site.setRule((p) => (p.includes("florence-ponte-vecchio") && /\.(webm|mp4)$/.test(p) ? { fail: true } : {}));
      const florenceIdx = await clickSlide("florence-ponte-vecchio");
      await page.locator('.slide.is-active[data-city="Florence"]').waitFor({ state: "attached" });
      await page.waitForFunction(() => document.querySelector('[data-slide-id="florence-ponte-vecchio"] video') === null);
      const fallbackPosterReady = await page.evaluate(() => {
        const img = document.querySelector<HTMLImageElement>('[data-slide-id="florence-ponte-vecchio"] img');
        return Boolean(img && img.complete && img.naturalWidth > 0);
      });
      assert.equal(fallbackPosterReady, true, "Failed video slide must keep its decoded poster visible");
      site.setRule(() => ({}));

      // 5. Missing poster AND video keeps prior scene/label visible and reverts selected dot.
      site.setRule((p) => (p.includes("rome-forum") ? { fail: true } : {}));
      await clickSlide("rome-forum");
      await page.waitForFunction((idx) => document.querySelector('[data-slide-select][aria-selected="true"]')?.getAttribute("data-slide-select") === String(idx), florenceIdx);
      const keptPrior = await page.evaluate(() => ({
        active: document.querySelector<HTMLElement>(".slide.is-active")?.dataset["slideId"],
        city: document.querySelector('[data-scene-city]')?.textContent,
      }));
      assert.equal(keptPrior.active, "florence-ponte-vecchio");
      assert.equal(keptPrior.city, "Florence");
      site.setRule(() => ({}));

      // 6. Wrap from last slide to first slide, reverse mid-dissolve with opaque coverage, and pause/resume.
      const lastId = await page.evaluate(() => {
        const all = document.querySelectorAll<HTMLElement>("[data-slide-id]");
        return all[all.length - 1]?.dataset["slideId"] ?? "";
      });
      await clickSlide(lastId);
      await page.waitForFunction((id) => document.querySelectorAll(".slide.is-under, .slide.is-fading-out").length === 0 && document.querySelector(`[data-slide-id="${id}"]`)?.classList.contains("is-active"), lastId);
      await clickSlide("amsterdam-canals");
      await page.waitForFunction(() => document.querySelector('[data-slide-id="amsterdam-canals"]')?.classList.contains("is-active"));
      await page.locator('[data-slide-id="amsterdam-canals"] video.is-ready').waitFor({ state: "attached", timeout: 10_000 });
      await page.waitForFunction(() => document.querySelectorAll(".slide.is-under, .slide.is-fading-out").length === 0);

      // Pause on Amsterdam, start fade to Paris, reverse back to Amsterdam mid-fade: zero background bleed.
      await page.locator("[data-slide-toggle]").click();
      await page.waitForFunction(() => document.querySelector<HTMLVideoElement>(".slide.is-active video")?.paused === true);
      await clickSlide("paris-eiffel");
      await page.waitForFunction(() => {
        const paris = document.querySelector<HTMLElement>('[data-slide-id="paris-eiffel"]');
        return Boolean(paris && paris.classList.contains("is-active") && Number.parseFloat(getComputedStyle(paris).opacity) > 0.25);
      });
      await clickSlide("amsterdam-canals");
      await page.waitForFunction(() => document.querySelector('[data-slide-id="amsterdam-canals"]')?.classList.contains("is-active"));
      const uncovered = await page.evaluate(() => {
        const ops = Array.from(document.querySelectorAll<HTMLElement>(".slide"))
          .map((el) => Number.parseFloat(getComputedStyle(el).opacity))
          .filter((op) => op > 0);
        return ops.reduce((rem, op) => rem * (1 - op), 1);
      });
      assert.ok(uncovered < 0.025, `Reversing mid-dissolve exposed ${(uncovered * 100).toFixed(1)}% stage background`);

      await page.locator("[data-slide-toggle]").click();
      await page.waitForFunction(() => document.querySelector<HTMLVideoElement>(".slide.is-active video")?.paused === false);

      assert.deepEqual(errors, [], `Unexpected page errors at ${viewport.width}x${viewport.height}: ${errors.join("; ")}`);

      await page.close();
    }

    // The full-bleed stage keeps the S7 boarding area above the controls, including on short phones.
    for (const [width, height] of [[1440, 900], [1280, 720], [1920, 1080], [834, 1194], [390, 844], [360, 740], [320, 568]] as const) {
      const page = await browser.newPage({ viewport: { width, height }, reducedMotion: "reduce" });
      await page.goto(site.origin);
      await page.locator('[data-slide-select="2"]').click();
      await page.locator('.slide.is-active[data-slide-id="berlin-friedrichstrasse-platform"]').waitFor();
      const layout = await page.evaluate(async () => {
        await document.fonts.ready;
        const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
        const ctas = Array.from(document.querySelectorAll(".hero-actions .cta"), (el) => el.getBoundingClientRect());
        const stage = box(".stage");
        return {
          stageHeight: stage.height,
          footerTop: box(".hero-footer").top,
          // Reserve through y=732 for the rider's feet at 7.8s (1920x1080 source, centered cover crop).
          riderBottom: stage.height / 2 + (732 - 540) * Math.max(stage.width / 1920, stage.height / 1080),
          ctaRows: new Set(ctas.map((r) => Math.round(r.top))).size,
          minCtaHeight: Math.min(...ctas.map((r) => r.height)),
          subVisible: box(".hero-sub").height > 0,
          overflow: document.documentElement.scrollWidth > innerWidth ||
            Array.from(document.querySelectorAll("header a, .cta, .scene-dock")).some((el) =>
              el.getBoundingClientRect().right > innerWidth || el.getBoundingClientRect().left < 0),
        };
      });
      assert.equal(layout.overflow, false, "Horizontal overflow at " + width);
      assert.equal(layout.stageHeight, height);
      // Allow 42px for the balanced hero headline and Spawnfile/Simfile note below the CTAs.
      assert.ok(layout.footerTop > layout.riderBottom - 42, "Controls obscure the rider at " + width);
      assert.equal(layout.ctaRows, 1);
      assert.ok(layout.minCtaHeight >= 44);
      assert.equal(layout.subVisible, width > 355);
      await page.close();
    }

    // 7. Full 12-slide carousel loop with shorter (450ms) and longer (2400ms) per-shot dissolve durations.
    site.setHtmlTransform((html) => html
      .replace(/(data-slide-id="amsterdam-canals"[^>]*data-dissolve-ms=")[^"]+(")/, "$1450$2")
      .replace(/(data-slide-id="florence-ponte-vecchio"[^>]*data-dissolve-ms=")[^"]+(")/, "$12400$2"));
    const loopPage = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await loopPage.goto(site.origin, { waitUntil: "domcontentloaded" });
    await loopPage.waitForFunction(() => {
      const img = document.querySelector<HTMLImageElement>(".slide.is-active img");
      return Boolean(img && img.complete && img.naturalWidth > 0);
    });
    const slideIds: string[] = await loopPage.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLElement>("[data-slide-id]")).map((el) => el.dataset["slideId"] ?? ""));
    assert.equal(slideIds.length, 12);

    const seenDissolves: Record<string, string> = {};
    for (let step = 1; step <= slideIds.length; step++) {
      const idx: number = step % slideIds.length;
      const expectedId = slideIds[idx]!;
      // Wrapping before the final scene settles is a reversal, tested separately above.
      if (idx === 0) await loopPage.waitForFunction(() => !document.querySelector(".slide.is-under, .slide.is-fading-out"));
      await loopPage.locator(`[data-slide-select="${idx}"]`).click();
      await loopPage.waitForFunction((id) => document.querySelector<HTMLElement>(".slide.is-active")?.dataset["slideId"] === id, expectedId);
      const info = await loopPage.evaluate(() => {
        const el = document.querySelector<HTMLElement>(".slide.is-active");
        const ops = Array.from(document.querySelectorAll<HTMLElement>(".slide"))
          .map((s) => Number.parseFloat(getComputedStyle(s).opacity)).filter((op) => op > 0);
        return {
          caption: [document.querySelector("[data-scene-city]")?.textContent,
            document.querySelector("[data-scene-tag]")?.textContent, document.querySelector("[data-scene-location]")?.textContent],
          expected: [el?.dataset["city"], el?.dataset["shotLabel"], el?.dataset["location"]],
          selected: document.querySelector('[role=tab][aria-selected="true"]')?.getAttribute("aria-controls"),
          panel: document.querySelector('[role=tabpanel][aria-hidden="false"]')?.id,
          dissolve: el?.style.getPropertyValue("--slide-dissolve") ?? "",
          videos: document.querySelectorAll("video").length,
          uncovered: ops.reduce((rem, op) => rem * (1 - op), 1),
        };
      });
      assert.deepEqual(info.caption, info.expected);
      assert.equal(info.selected, info.panel);
      seenDissolves[expectedId] = info.dissolve;
      assert.ok(info.videos <= 2, "Scrubbing must not accumulate videos");
      assert.ok(info.uncovered < 0.025, `Empty background exposed entering ${expectedId}: ${(info.uncovered * 100).toFixed(1)}%`);
    }
    assert.equal(seenDissolves["paris-eiffel"], "450ms", "Outgoing shorter dissolve (450ms) must apply to next slide");
    assert.equal(seenDissolves["amsterdam-canals"], "2400ms", "Outgoing longer wrap dissolve (2400ms) must apply on return to first slide");
    site.setHtmlTransform(null);
    await loopPage.close();
  },
);
