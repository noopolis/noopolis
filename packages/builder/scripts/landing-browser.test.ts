// Browser tests for the static landing page, pre-video transfer budget, reduced-motion mode,
// the three builder entry CTA flows and redirects for legacy root builder deep links.
import assert from "node:assert/strict";
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "vitest";
import { driver, launchChrome } from "./chrome-driver.ts";
import { assertCompactCovers, waitForNewSimulation } from "./new-simulation-driver.ts";

const defaultDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../website/dist");
const websiteDist = path.resolve(process.env["NOOPOLIS_WEBSITE_DIST"] ?? defaultDist);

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

function serveWebsite(port = 0): Promise<StaticServer> {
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
    const site = await serveWebsite();
    t.onTestFinished(async () => {
      await browser.close();
      await site.close();
    });

    // 1. Pre-video transfer budget & lazy video window (current + next only).
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    let sawVideo = false;
    const responses: Promise<void>[] = [];
    let preVideoBytes = 0;
    const preVideoResources: { url: string; bytes: number }[] = [];
    page.on("response", (res) => {
      const url = res.url();
      if (/\.(webm|mp4)(\?|$)/.test(url)) {
        sawVideo = true;
        return;
      }
      if (sawVideo) return;
      responses.push(res.body().then((body) => {
        preVideoBytes += body.byteLength;
        preVideoResources.push({ url: new URL(url).pathname, bytes: body.byteLength });
      }));
    });

    await page.goto(site.origin, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => {
      const img = document.querySelector<HTMLImageElement>(".slide.is-active img");
      return Boolean(img && img.complete && img.naturalWidth > 0);
    });
    if (!sawVideo) await page.waitForResponse(/\.(webm|mp4)$/);
    await Promise.all(responses);
    assert.ok(
      preVideoBytes < 300 * 1024,
      `Landing transfer before first clip was ${preVideoBytes} bytes (limit 307200): ${JSON.stringify(preVideoResources)}`,
    );

    // The title, brand and links sit directly over the film. Only the dock has a panel.
    assert.equal(await page.title(), "Noopolis | Simulate agentic societies and organizations.");
    assert.equal(
      await page.locator('meta[name="description"]').getAttribute("content"),
      "Build a city, a bank or a company of AI agents. Change a rule, run it again and compare.",
    );
    assert.equal((await page.locator("h1").textContent())?.trim(), "Simulate agentic societies and organizations.");
    assert.equal((await page.locator(".hero-sub").textContent())?.trim(),
      "Build a city, a bank or a company of AI agents. Change a rule, run it again and compare.");
    assert.equal((await page.locator(".hero-note").textContent())?.trim(),
      "Your sim is plain files: Spawnfile for the agents, Simfile for the world.");
    assert.deepEqual(
      await page.locator(".hero-note a").evaluateAll((links) =>
        links.map((a) => ({ text: a.textContent?.trim(), href: a.getAttribute("href") }))),
      [
        { text: "Spawnfile", href: "https://spawnfile.com" },
        { text: "Simfile", href: "https://simfile.org" },
      ],
    );
    assert.deepEqual(await page.locator("header a, footer a").evaluateAll((links) => links.map((a) => a.getAttribute("href"))),
      ["/builder/", "/builder/", "/docs/", "/blog/", "https://github.com/noopolis/noopolis",
        "https://www.openstreetmap.org/copyright", "/notices/"]);
    const layoutCheck = await page.evaluate(() => {
      const layers = Array.from(document.querySelectorAll("header, header nav, header > a, .hero-copy"), (el) => getComputedStyle(el));
      const footer = document.querySelector<HTMLElement>(".page-footer")!;
      return {
        dockFilter: getComputedStyle(document.querySelector(".scene-dock")!).backdropFilter,
        open: layers.length === 4 && layers.every((s) => s.backgroundColor === "rgba(0, 0, 0, 0)"
          && s.boxShadow === "none" && s.backdropFilter === "none" && s.borderTopWidth === "0px"),
        fades: ["header", ".hero-copy"].map((selector) => getComputedStyle(document.querySelector(selector)!, "::before").backgroundImage),
        fontSizes: ["h1", ".hero-sub", "nav a", ".cta", "[data-scene-city]"].map((selector) =>
          parseFloat(getComputedStyle(document.querySelector(selector)!).fontSize)),
        footerText: footer.textContent?.trim() ?? "",
        osmInHero: Boolean(document.querySelector(".landing .osm-credit")),
        stageBottom: document.querySelector(".stage")!.getBoundingClientRect().bottom,
        footerTop: footer.getBoundingClientRect().top,
      };
    });
    assert.ok(layoutCheck.open);
    assert.equal(layoutCheck.dockFilter, "blur(8px)");
    for (const fade of layoutCheck.fades) assert.match(fade, /linear-gradient/);
    assert.deepEqual(layoutCheck.fontSizes, [44.64, 19.008, 16, 16, 16]);
    assert.equal(layoutCheck.stageBottom, 900);
    assert.equal(await page.locator("#scene-tray img[src]").count(), 0, "Closed tray must defer thumbnail requests");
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
    const stage = await waitForNewSimulation(page);
    assert.equal((await page.locator("#starter-title").textContent())?.trim(), "Amsterdam");
    assert.ok((await stage.getByRole("listitem").count()) >= 4, "New simulation must list selectable worlds");
    assert.equal(await stage.getByRole("button", { name: /^Start / }).filter({ visible: true }).count(), 1, "New simulation must show one visible Start CTA");
    await assertCompactCovers(page);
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
    const posters = new Set<string>();
    reducedPage.on("request", (req) => {
      if (/\.(webm|mp4)(\?|$)/.test(req.url())) videoRequests.push(req.url());
      if (/\.(webp|avif)$/.test(req.url())) posters.add(new URL(req.url()).pathname);
    });
    await reducedPage.goto(site.origin, { waitUntil: "load" });
    assert.deepEqual([...posters], ["/landing/amsterdam-canals.avif"]);
    await reducedPage.locator('[data-slide-select="1"]').click();
    await reducedPage.locator('.slide.is-active[data-city="Paris"]').waitFor();
    assert.equal(await reducedPage.locator("[data-scene-city]").textContent(), "Paris");
    assert.equal(await reducedPage.locator("video").count(), 0);
    assert.deepEqual(videoRequests, []);
    await reducedPage.close();

    // 5. No orphan word on the last line of the headline across desktop, tablet and phone widths.
    for (const [width, height] of [[1440, 900], [1920, 1080], [820, 1180], [390, 844]] as const) {
      const wrapPage = await browser.newPage({ viewport: { width, height }, reducedMotion: "reduce" });
      await wrapPage.goto(site.origin, { waitUntil: "load" });
      const lines = await wrapPage.evaluate(async () => {
        await document.fonts.ready;
        const node = document.querySelector("h1")?.firstChild;
        if (!node || !node.textContent) return [];
        const byTop = new Map<number, string[]>();
        for (const match of node.textContent.matchAll(/\S+/g)) {
          const range = document.createRange();
          range.setStart(node, match.index);
          range.setEnd(node, match.index + match[0].length);
          const top = Math.round(range.getBoundingClientRect().top);
          const key = [...byTop.keys()].find((k) => Math.abs(k - top) < 5) ?? top;
          byTop.set(key, [...(byTop.get(key) ?? []), match[0]]);
        }
        return [...byTop.values()];
      });
      const lastLine = lines.at(-1) ?? [];
      assert.ok(lastLine.length >= 2, `Orphan word on headline last line at ${width}px: ${JSON.stringify(lines)}`);
      await wrapPage.close();
    }

    // 6. Phone viewports keep live text sizes and hide the file note only under 600px height.
    for (const [width, height, expectNote] of [[390, 664, true], [375, 553, false], [360, 640, true]] as const) {
      const phonePage = await browser.newPage({ viewport: { width, height }, reducedMotion: "reduce" });
      await phonePage.goto(site.origin, { waitUntil: "load" });
      const phone = await phonePage.evaluate(() => ({
        h1: parseFloat(getComputedStyle(document.querySelector("h1")!).fontSize),
        sub: parseFloat(getComputedStyle(document.querySelector(".hero-sub")!).fontSize),
        note: parseFloat(getComputedStyle(document.querySelector(".hero-note")!).fontSize),
        noteVisible: document.querySelector(".hero-note")!.getBoundingClientRect().height > 0,
      }));
      assert.equal(phone.h1, 21, `Headline size at ${width}x${height}`);
      assert.equal(phone.sub, 13.5, `Subline size at ${width}x${height}`);
      assert.ok(phone.note >= 12, `Note size at ${width}x${height}`);
      assert.equal(phone.noteVisible, expectNote, `Note visibility at ${width}x${height}`);
      await phonePage.close();
    }

    assert.deepEqual(errors, [], `Page errors: ${errors.join("; ")}`);
  },
);

test("scene dock previews without switching and supports keyboard, drag, touch and focus return", { skip: !driver }, async (t) => {
  const browser = await launchChrome();
  const site = await serveWebsite();
  t.onTestFinished(async () => {
    await browser.close();
    await site.close();
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  await page.goto(site.origin);
  const tabs = page.getByRole("tab");
  const trigger = page.getByRole("button", { name: /Amsterdam/ });
  const selected = page.getByRole("tab", { selected: true });
  assert.equal(await tabs.count(), 12);
  assert.equal(await trigger.count(), 1);
  assert.equal(await page.getByRole("option").count(), 0);
  await tabs.nth(1).hover();
  assert.equal(await page.locator("[data-scene-city]").textContent(), "Paris");
  assert.equal(await selected.getAttribute("data-slide-select"), "0");
  assert.equal(await page.locator(".slide.is-active").getAttribute("data-city"), "Amsterdam");
  await page.mouse.move(10, 200);
  await trigger.focus();
  await page.keyboard.press("Enter");
  const options = page.getByRole("option");
  assert.equal(await options.count(), 12);
  assert.equal(await page.locator('#scene-tray img[loading="lazy"][src]').count(), 12);
  await page.waitForFunction(() => document.querySelector<HTMLImageElement>("#scene-tray img")!.naturalWidth > 0);
  assert.equal(await page.locator("[role=option]:focus").count(), 1);
  await page.keyboard.press("End");
  await page.locator('.slide.is-active[data-city="Florence"]').waitFor();
  assert.equal(await page.locator('[role=option]:focus[aria-selected="true"]').count(), 1);
  await page.keyboard.press("ArrowRight");
  await page.locator('.slide.is-active[data-city="Amsterdam"]').waitFor();
  await page.keyboard.press("ArrowDown");
  await page.locator('.slide.is-active[data-city="Paris"]').waitFor();
  await page.keyboard.press("Escape");
  assert.equal(await page.locator('[aria-controls="scene-tray"]:focus[aria-expanded="false"]').count(), 1);
  await page.keyboard.press("Tab");
  assert.equal(await page.locator('[role=tab]:focus[aria-selected="true"]').count(), 1);
  await page.keyboard.press("Home");
  await page.locator('.slide.is-active[data-city="Amsterdam"]').waitFor();
  await page.keyboard.press("ArrowLeft");
  await page.locator('.slide.is-active[data-city="Florence"]').waitFor();
  await page.keyboard.press("c");
  await page.getByRole("button", { name: "Close scene picker" }).click();
  assert.equal(await options.count(), 0);
  await tabs.first().hover();
  await page.mouse.down();
  await tabs.nth(3).hover({ force: true });
  await page.mouse.up();
  await page.locator('.slide.is-active[data-city="Tokyo"]').waitFor();
  assert.equal(await selected.getAttribute("data-slide-select"), "3");
  assert.equal(await page.locator("video").count(), 0);
  await page.close();

  const phone = await browser.newPage({ viewport: { width: 320, height: 568 }, hasTouch: true });
  await phone.goto(site.origin);
  await phone.getByRole("button", { name: "Pause film" }).tap();
  const picker = phone.locator('[aria-controls="scene-tray"]');
  await picker.tap();
  await phone.getByRole("option", { name: /Friedrichstraße/ }).tap();
  await phone.locator('.slide.is-active[data-slide-id="berlin-friedrichstrasse-platform"]').waitFor();
  assert.equal(await picker.getAttribute("aria-expanded"), "true");
  assert.match(await picker.innerText(), /03\/12/);
  await phone.locator("h1").tap();
  assert.equal(await picker.getAttribute("aria-expanded"), "false");
  await phone.getByRole("tab").last().tap();
  await phone.locator('.slide.is-active[data-city="Florence"]').waitFor();
  assert.equal(await phone.getByRole("button", { name: "Play film" }).count(), 1);
  const touch = await phone.context().newCDPSession(phone);
  const cues = await phone.getByRole("tab").evaluateAll((buttons) => buttons.map((el) => {
    const rect = el.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  }));
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [cues[0]!] });
  await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [cues[5]!] });
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await phone.locator('.slide.is-active[data-slide-id="berlin-alexanderplatz"]').waitFor();
  assert.equal(await phone.locator(".is-scrubbing").count(), 0);
  assert.ok(await phone.evaluate(() => Array.from(document.querySelectorAll("video")).every((video) => video.paused)));
  await phone.emulateMedia({ reducedMotion: "reduce" });
  await phone.waitForFunction(() => !document.querySelector("video"));
  assert.equal(await phone.locator("[data-slide-toggle]").isDisabled(), true);
});
