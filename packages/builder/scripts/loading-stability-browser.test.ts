// Guards that the world loads without moving anything: the chrome the shell paints keeps its boxes until every
// layer is in, no visible control moves while the world, its meshes, agents and vehicles arrive (no layout shift
// after the shell), and the layout preview frames the world through the camera the engine then draws with.
import assert from "node:assert/strict";
import { beforeAll, describe, test } from "vitest";
import type { Browser } from "playwright-core";
import { emptyWorkspace, validateSociety } from "@noopolis/model";
import { launchChrome } from "./chrome-driver.ts";
import { serveDist, type StaticSite } from "./static-site-driver.ts";
import { leaveUndrawn } from "./time-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

const driver = process.env.NOOPOLIS_PLAYWRIGHT;

// The chrome the static shell paints, as the shell's element and the app's element that takes its place.
const shellChrome: [shell: string, app: string][] = [
  [".topbar", ".topbar"], [".work-area", ".work-area"], [".header-picker", ".header-picker"],
  [".header-actions", ".header-actions"], [".skeleton-dock", ".live-strip"],
];
// Controls whose place must hold from the app's first frame until every layer is in.
const controls = ".topbar :is(a, button), .world-hud :is(h1, p, button, .stat-tile, .city-search), " +
  ".live-strip > button, .add-wrap button, .map-dock button";
// Measured on cold Ubuntu CI when preloaded DM Sans replaces fallback sans: .header-picker widens 316.7 -> 320.8 px
// and shifts x 481.6 -> 479.6 px while y and height stay identical. Same-phase drift and vertical shift stay 0 px.
const FONT_SWAP_WIDTH_PX = 6;
const FONT_SWAP_X_PX = 6;
const FONT_SWAP_ANCHOR_PX = 0.2;
const parseBox = (box = ""): [number, number, number, number] => {
  const [x = 0, y = 0, w = 0, h = 0] = box.split(",").map(Number);
  return [x, y, w, h];
};

interface BoxSample { fontReady: boolean; snap: Record<string, string> }
interface Watch { boxes: BoxSample[]; shift: number; cameras: string[] }

// Runs in the page from its first byte: the box of every watched element on every frame, the layout shift after
// the first paint and each camera the pane is stamped with.
const watch = ({ chrome, controls }: { chrome: string[]; controls: string }): void => {
  const seen: Watch = { boxes: [], shift: 0, cameras: [] };
  Object.assign(window, { __watch: seen });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[])
      if (!entry.hadRecentInput) seen.shift += entry.value;
  }).observe({ type: "layout-shift", buffered: true });
  new MutationObserver((records) => {
    for (const record of records) {
      const camera = record.target instanceof HTMLElement ? record.target.dataset["camera"] : undefined;
      if (camera && seen.cameras.at(-1) !== camera) seen.cameras.push(camera);
    }
  }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-camera"] });
  const box = (el: Element): string => {
    const r = el.getBoundingClientRect();
    return [r.x, r.y, r.width, r.height].map((n) => n.toFixed(1)).join(",");
  };
  const shown = (el: Element): boolean => el.getClientRects().length > 0 && getComputedStyle(el).visibility === "visible";
  const fontLoaded = (): boolean => {
    let loaded = false;
    document.fonts.forEach((f) => { if (f.family.replace(/^["']|["']$/g, "") === "DM Sans" && f.status === "loaded") loaded = true; });
    return loaded;
  };
  const sample = (): void => {
    const snap: Record<string, string> = {};
    for (const selector of chrome) {
      const el = document.querySelector(selector);
      if (el && shown(el)) snap[selector] = box(el);
    }
    document.querySelectorAll(controls).forEach((el, i) => {
      if (shown(el)) snap["control " + (el.getAttribute("aria-label") ?? el.textContent?.trim() ?? i) + " " + el.className] = box(el);
    });
    seen.boxes.push({ fontReady: fontLoaded(), snap });
  };
  const onParsed = (): void => {
    sample();
    // Preloaded DM Sans can finish decoding a millisecond after DOMContentLoaded on a cold browser; sample once it lands too.
    void document.fonts.ready.then(sample);
  };
  const frame = (): void => {
    sample();
    requestAnimationFrame(frame);
  };
  // Sample the static shell as soon as its HTML parses too, so a warm cache that mounts before the first rAF still records it.
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", onParsed, { once: true });
  else onParsed();
  requestAnimationFrame(frame);
};

describe.skipIf(!driver)("loading without moving", () => {
  let browser: Browser, site: StaticSite;
  beforeAll(async () => {
    browser = await launchChrome();
    site = await serveDist();
    return async () => {
      await browser.close();
      await site.close();
    };
  });

  for (const slug of ["amsterdam", "rome"])
    test(`${slug}: the chrome holds its boxes, nothing shifts and the preview's camera is the engine's`, async () => {
      const { registryDocument } = await import("../src/simulation/catalog/index.ts");
      const society = validateSociety(registryDocument("society/" + slug));
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
      try {
        // The test reads boxes and cameras, never a picture.
        await leaveUndrawn(page);
        await page.addInitScript(watch, { chrome: shellChrome.flatMap(([shell, app]) => [shell, app]), controls });
        await openWithWorkspace(page, site.origin + "canvas/?project=" + society.id + "#world",
          { ...emptyWorkspace(), active: society.id, societies: [society] });
        // A whole city's session opens in up to a minute on a loaded runner; this test checks boxes, not speed.
        await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 60_000 });
        await page.locator(".load-progress").waitFor({ state: "detached" });
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
        const seen = await page.evaluate(() => (window as unknown as { __watch: Watch }).__watch);
        const hasShell = (entry: BoxSample): boolean => shellChrome.every(([shell]) => shell in entry.snap);
        const first = seen.boxes.find(hasShell);
        const last = seen.boxes.at(-1);
        assert.ok(first && last, "the shell's chrome painted");
        const fontSwapped = !first.fontReady && last.fontReady;
        for (const [shell, app] of shellChrome) {
          // The playback dock is anchored at the bottom right; a project with a rulebook adds a Laws button to its left.
          const edges = (box = ""): string => { const [x, y, w, h] = parseBox(box); return [x + w, y, h].join(); };
          if (app === ".live-strip") assert.equal(edges(last.snap[app]), edges(first.snap[shell]), "the playback dock keeps the shell dock's right edge, top and height");
          else if (fontSwapped && (app === ".header-picker" || app === ".header-actions")) {
            const [x0, y0, w0, h0] = parseBox(first.snap[shell]), [x1, y1, w1, h1] = parseBox(last.snap[app]);
            assert.equal(y1, y0, `${app} moved vertically on font load`);
            assert.equal(h1, h0, `${app} changed height on font load`);
            assert.ok(Math.abs(w1 - w0) <= FONT_SWAP_WIDTH_PX, `${app} width changed ${w0} -> ${w1} on font load`);
            assert.ok(Math.abs(x1 - x0) <= FONT_SWAP_X_PX, `${app} x shifted ${x0} -> ${x1} on font load`);
            if (app === ".header-picker") assert.ok(Math.abs((x1 + w1 / 2) - (x0 + w0 / 2)) <= FONT_SWAP_ANCHOR_PX, `${app} center shifted on font load`);
            else assert.ok(Math.abs((x1 + w1) - (x0 + w0)) <= FONT_SWAP_ANCHOR_PX, `${app} right edge shifted on font load`);
          }
          else assert.equal(last.snap[app], first.snap[shell], `${app} keeps the box the shell gave ${shell}`);
        }
        // Every control keeps its place from the frame it first shows until the end (it may only grow downwards).
        // Pre-font and post-font samples are each checked exactly; only the single DM Sans load transition allows a bounded horizontal metric shift.
        const seenControl = new Map<string, { box: string; fontReady: boolean }>();
        for (const { fontReady, snap } of seen.boxes) {
          for (const [key, value] of Object.entries(snap)) {
            if (!key.startsWith("control ")) continue;
            const before = seenControl.get(key);
            if (!before) { seenControl.set(key, { box: value, fontReady }); continue; }
            const variableWidth = /canvas-heading|live|^control (Find|Show session|Edit live)/.test(key);
            if (!before.fontReady && fontReady) {
              const [x0, y0, w0, h0] = parseBox(before.box), [x1, y1, w1, h1] = parseBox(value);
              assert.equal(y1, y0, `${key} moved vertically on font load`);
              assert.equal(h1, h0, `${key} changed height on font load`);
              assert.ok(Math.abs(x1 - x0) <= FONT_SWAP_X_PX, `${key} shifted horizontally ${x0} -> ${x1} on font load`);
              if (!variableWidth) assert.ok(Math.abs(w1 - w0) <= FONT_SWAP_WIDTH_PX, `${key} changed width ${w0} -> ${w1} on font load`);
              seenControl.set(key, { box: value, fontReady: true });
              continue;
            }
            const [x0, y0, w0] = before.box.split(","), [x1, y1, w1] = value.split(",");
            assert.deepEqual([x1, y1], [x0, y0], `${key} moved`);
            if (!variableWidth) assert.equal(w1, w0, `${key} changed width`);
          }
        }
        assert.equal(seen.shift, 0, "layout shift after the shell");
        // The layout preview and every drawn frame share the projection: the same axes and viewport, and the same
        // scale and origin within a tenth of a percent and a third of a pixel (roof signs, which need the
        // browser's fonts, can raise the drawn framing height a little on a first visit).
        const cameras = seen.cameras.map((key) => key.split(" ").map(Number));
        assert.ok(cameras.length >= 1, "the street view stamps its camera");
        const [reference] = cameras;
        for (const camera of cameras) {
          assert.deepEqual(camera.slice(0, 2).concat(camera.slice(5)), reference?.slice(0, 2).concat(reference.slice(5)), "axes and viewport");
          const [, , scale = 0, ox = 0, oy = 0] = camera, [, , refScale = 1, refX = 0, refY = 0] = reference ?? [];
          assert.ok(Math.abs(scale / refScale - 1) < 1e-3, `scale ${scale} against ${refScale}`);
          assert.ok(Math.abs(ox - refX) < 0.34 && Math.abs(oy - refY) < 0.34, `origin ${ox},${oy} against ${refX},${refY}`);
        }
      } finally {
        await page.close();
      }
    });
});
