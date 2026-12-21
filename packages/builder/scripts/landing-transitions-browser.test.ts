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
      await page.waitForFunction(() => document.querySelectorAll(".slide.is-under").length > 0 || document.querySelector('[data-scene-city]')?.textContent === "New York");
      const midDissolve = await page.evaluate(() => {
        const active = document.querySelector<HTMLElement>(".slide.is-active");
        const under = document.querySelector<HTMLElement>(".slide.is-under");
        return {
          activeId: active?.dataset["slideId"],
          slideDissolve: active?.style.getPropertyValue("--slide-dissolve") ?? "",
          underOpacity: under ? Number.parseFloat(getComputedStyle(under).opacity) : null,
          activeZ: active ? Number(getComputedStyle(active).zIndex) : 0,
          underZ: under ? Number(getComputedStyle(under).zIndex) : 0,
        };
      });
      assert.equal(midDissolve.activeId, "new-york-midtown");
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
      await page.waitForFunction(() => document.querySelector('[data-scene-city]')?.textContent === "Amsterdam");
      await page.waitForFunction(() => document.querySelectorAll(".slide.is-under, .slide.is-fading-out").length === 0);
      assert.ok(maxBg < 0.15, `Rapid switching flashed dark stage background (${(maxBg * 100).toFixed(1)}%)`);

      // 3. Slow network waits for incoming media before starting dissolve (no black flash).
      site.setRule((p) => (/\.(webm|mp4|avif|webp)$/.test(p) ? { delayMs: 700 } : {}));
      await clickSlide("athens-acropolis");
      const slowMidShot = await page.screenshot({ type: "png" });
      assert.ok(stageBackgroundRatio(slowMidShot) < 0.15, "Slow network exposed stage background before poster decoded");
      await page.waitForFunction(() => document.querySelector('[data-scene-city]')?.textContent === "Classical Athens");
      site.setRule(() => ({}));
      await page.waitForFunction(() => document.querySelectorAll(".slide.is-under, .slide.is-fading-out").length === 0);

      // 4. Failed video (HTTP 404) falls back cleanly to poster without errors or stuck video element.
      site.setRule((p) => (p.includes("florence-ponte-vecchio") && /\.(webm|mp4)$/.test(p) ? { fail: true } : {}));
      const florenceIdx = await clickSlide("florence-ponte-vecchio");
      await page.waitForFunction(() => document.querySelector('[data-scene-city]')?.textContent === "Florence");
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

      // Portrait composition guard: keep hero footer compact below the doorway/torso/feet band with 1-row CTAs.
      const layout = await page.evaluate(() => {
        const landing = document.querySelector<HTMLElement>(".landing")!.getBoundingClientRect();
        const footer = document.querySelector<HTMLElement>(".hero-footer")!.getBoundingClientRect();
        const wm = document.querySelector<HTMLElement>(".hero-wordmark")!;
        const range = document.createRange();
        range.selectNodeContents(wm);
        const wmTextRight = range.getBoundingClientRect().right;
        const ctas = Array.from(document.querySelectorAll<HTMLElement>(".hero-actions .cta")).map((el) => el.getBoundingClientRect());
        return {
          footerTopRatio: footer.top / landing.height,
          wmFontPx: Number.parseFloat(getComputedStyle(wm).fontSize),
          wmTextRightRatio: wmTextRight / window.innerWidth,
          ctaRows: new Set(ctas.map((r) => Math.round(r.top))).size,
          minCtaHeight: ctas.length ? Math.min(...ctas.map((r) => r.height)) : 0,
          overflowX: document.documentElement.scrollWidth > window.innerWidth,
        };
      });
      assert.equal(layout.overflowX, false, `Horizontal overflow at ${viewport.width}x${viewport.height}`);
      if (viewport.width <= 520) {
        assert.ok(layout.footerTopRatio >= 0.70, `Portrait hero-footer rose too high (${(layout.footerTopRatio * 100).toFixed(1)}% < 70%)`);
        assert.equal(layout.ctaRows, 1, "Portrait CTAs must fit on a single row");
        assert.ok(layout.minCtaHeight >= 40, `Portrait CTA height too small (${layout.minCtaHeight}px)`);
      } else {
        assert.ok(layout.wmFontPx >= 72, `Desktop wordmark too small (${layout.wmFontPx}px)`);
        assert.ok(layout.footerTopRatio >= 0.67, `Desktop hero-footer rose too high (${(layout.footerTopRatio * 100).toFixed(1)}% < 67%)`);
        assert.ok(layout.wmTextRightRatio <= 0.42, `Desktop wordmark S encroached right (${(layout.wmTextRightRatio * 100).toFixed(1)}% > 42%)`);
      }
      await page.close();
    }

    // Short phone guards (360x740 and 320x568): hero-footer flows cleanly below .stage with >=40px CTAs and zero overflow.
    for (const shortVp of [{ width: 360, height: 740 }, { width: 320, height: 568 }]) {
      const shortPage = await browser.newPage({ viewport: shortVp, reducedMotion: "reduce" });
      await shortPage.goto(site.origin, { waitUntil: "domcontentloaded" });
      const shortLayout = await shortPage.evaluate(() => {
        const stage = document.querySelector<HTMLElement>(".stage")!.getBoundingClientRect();
        const footer = document.querySelector<HTMLElement>(".hero-footer")!.getBoundingClientRect();
        const ctas = Array.from(document.querySelectorAll<HTMLElement>(".hero-actions .cta")).map((el) => el.getBoundingClientRect());
        return {
          stageBottom: stage.bottom,
          footerTop: footer.top,
          overflowX: document.documentElement.scrollWidth > window.innerWidth,
          minCtaHeight: ctas.length ? Math.min(...ctas.map((r) => r.height)) : 0,
        };
      });
      assert.ok(shortLayout.footerTop >= shortLayout.stageBottom - 1, `Short phone hero-footer overlapped stage at ${shortVp.width}x${shortVp.height}`);
      assert.equal(shortLayout.overflowX, false, `Horizontal overflow at ${shortVp.width}x${shortVp.height}`);
      assert.ok(shortLayout.minCtaHeight >= 40, `CTA height too small at ${shortVp.width}x${shortVp.height} (${shortLayout.minCtaHeight}px)`);
      await shortPage.close();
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
      await loopPage.locator(`[data-slide-select="${idx}"]`).click();
      await loopPage.waitForFunction((id) => document.querySelector<HTMLElement>(".slide.is-active")?.dataset["slideId"] === id, expectedId);
      const info = await loopPage.evaluate(() => {
        const el = document.querySelector<HTMLElement>(".slide.is-active");
        const ops = Array.from(document.querySelectorAll<HTMLElement>(".slide"))
          .map((s) => Number.parseFloat(getComputedStyle(s).opacity)).filter((op) => op > 0);
        return {
          dissolve: el?.style.getPropertyValue("--slide-dissolve") ?? "",
          uncovered: ops.reduce((rem, op) => rem * (1 - op), 1),
        };
      });
      seenDissolves[expectedId] = info.dissolve;
      assert.ok(info.uncovered < 0.025, `Empty background exposed entering ${expectedId}: ${(info.uncovered * 100).toFixed(1)}%`);
    }
    assert.equal(seenDissolves["paris-eiffel"], "450ms", "Outgoing shorter dissolve (450ms) must apply to next slide");
    assert.equal(seenDissolves["amsterdam-canals"], "2400ms", "Outgoing longer wrap dissolve (2400ms) must apply on return to first slide");
    site.setHtmlTransform(null);
    await loopPage.close();
  },
);
