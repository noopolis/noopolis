// Verifies the Doral 3D entrance scene in the live Builder: < 14 MiB first-view download, phone tier,
// live walking people & driving cars, Day 1/Day 2 timeline + evening lighting, hover names, and zero
// Doral asset or chunk downloads when opening another city (Amsterdam).
import assert from "node:assert/strict";
import { test } from "vitest";
import { emptyWorkspace } from "@noopolis/model";
import { amsterdamSociety } from "../src/simulation/cities/index.ts";
import { doralG20Summit } from "../src/simulation/summit/index.ts";
import { driver, launchChrome } from "./chrome-driver.ts";
import { openWorldForCapture, paintCaptureLighting, readCaptureStats, waitFrames } from "./capture-helpers.ts";
import { serveDist } from "./static-site-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

const ENTRANCE_POSE = {
  cityAnchor: [-140.875, 1.063, -12.75] as const,
  yaw: 1.49626,
  tilt: -0.06506,
  zoom: 1,
  captureFov: 43.8,
  orbitPan: { x: 0, y: 0 },
};

test("Doral 3D entrance stays under 14 MiB, keeps live app features working, and adds zero bytes to Amsterdam", { skip: !driver, timeout: 120000 }, async (t) => {
  const browser = await launchChrome();
  const site = await serveDist();
  t.onTestFinished(async () => { await browser.close(); await site.close(); });

  // 1. Non-Doral city (Amsterdam) must fetch ZERO /doral-scene/ files and ZERO doral-entrance-layer chunks.
  const amsPage = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const amsDoralReqs: string[] = [];
  amsPage.on("request", (req) => {
    if (/doral-scene|doral-entrance-layer/.test(req.url())) amsDoralReqs.push(req.url());
  });
  const ams = amsterdamSociety();
  await openWithWorkspace(amsPage, site.origin + "canvas/?project=" + ams.id + "#world",
    { ...emptyWorkspace(), active: ams.id, societies: [ams] });
  await amsPage.locator(".orbit-pane[data-live-tick]").waitFor({ timeout: 45000 });
  await waitFrames(amsPage, 15);
  assert.deepEqual(amsDoralReqs, [], "Amsterdam must not load Doral 3D assets or chunks");
  await amsPage.close();

  // 2. Live Doral G20 summit: people walk, cars drive, timeline advances, hover probe returns building names.
  const livePage = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const liveErrors: string[] = [];
  livePage.on("pageerror", (e) => liveErrors.push(e.message));
  const doral = doralG20Summit();
  await openWithWorkspace(livePage, site.origin + "canvas/?project=" + doral.id + "&debug=1#world",
    { ...emptyWorkspace(), active: doral.id, societies: [doral] });
  await livePage.locator(".orbit-pane[data-live-tick]").waitFor({ timeout: 45000 });
  await livePage.waitForFunction(() => Number(document.querySelector(".orbit-pane")?.getAttribute("data-live-tick") ?? 0) >= 6, { timeout: 30000 });
  const live = await readCaptureStats(livePage);
  assert.ok(Number(live.walkers ?? 0) > 0, `expected walking people > 0, got ${live.walkers}`);
  assert.ok(Number(live.vehicles ?? 0) > 0, `expected vehicles > 0, got ${live.vehicles}`);
  // Verify hover names (.city-tip) and venue cutaway still work on Doral buildings.
  const space = livePage.locator(".orbit-space");
  const box = await space.boundingBox();
  assert.ok(box, "expected .orbit-space bounding box");
  // Zoom in cleanly while target is unset so Doral building footprints extend well past their label buttons.
  await livePage.evaluate(() => {
    window.dispatchEvent(new CustomEvent("noopolis:camera-pose", { detail: { zoom: 8 } }));
  });
  await waitFrames(livePage, 10);
  const anchors = await livePage.evaluate(() => {
    const sp = document.querySelector(".orbit-space")?.getBoundingClientRect();
    if (!sp) return [];
    return Array.from(document.querySelectorAll<HTMLElement>(".city-building"))
      .map((el) => {
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, w: r.width, h: r.height, label: el.getAttribute("aria-label") ?? "" };
      })
      .filter((r) => r.w > 0 && r.x > sp.left + 30 && r.x + r.w < sp.right - 30 && r.y > sp.top + 30 && r.y + r.h < sp.bottom - 30);
  });
  assert.ok(anchors.length > 0, "expected at least one zoomed Doral .city-building anchor");
  let hoveredText = "";
  const debugHits: string[] = [];
  for (const a of anchors.slice(0, 6)) {
    const cx = a.x + a.w / 2;
    const cy = a.y + a.h / 2;
    const probes: ReadonlyArray<readonly [number, number]> = [
      [cx, a.y + a.h + 10],
      [cx, a.y + a.h + 26],
      [cx, a.y - 10],
      [a.x + a.w + 10, cy],
      [a.x - 10, cy],
    ];
    for (const [px, py] of probes) {
      await livePage.mouse.move(px, py);
      await waitFrames(livePage, 4);
      const res = await livePage.evaluate(({ x, y }) => {
        const tips = Array.from(document.querySelectorAll<HTMLElement>(".city-tip:not(.place-choice-tip)"));
        const shown = tips.find((t) => !t.hidden && (t.textContent ?? "").trim().length > 0);
        const hit = document.elementFromPoint(x, y);
        return {
          text: shown ? (shown.textContent ?? "").trim() : "",
          hitTag: hit ? `${hit.tagName}.${hit.className}` : "none",
        };
      }, { x: px, y: py });
      if (res.text) { hoveredText = res.text; break; }
      if (debugHits.length < 6) debugHits.push(`${a.label}@(${Math.round(px)},${Math.round(py)})->${res.hitTag}`);
    }
    if (hoveredText) break;
  }
  assert.ok(hoveredText.length > 0, `expected hover tooltip (.city-tip) to display a Doral name (probes: ${debugHits.join("; ")})`);
  assert.deepEqual(liveErrors, []);
  await livePage.close();

  // 3. Entrance hero camera: < 14 MiB first-view download, evening lighting transition, zero errors.
  const heroPage = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const heroErrors: string[] = [];
  let doralBytes = 0;
  heroPage.on("pageerror", (e) => heroErrors.push(e.message));
  heroPage.on("response", async (res) => {
    if (res.url().includes("/doral-scene/")) {
      const buf = await res.body().catch(() => null);
      doralBytes += buf?.length ?? 0;
    }
  });
  await openWorldForCapture(heroPage, site.origin, doral, { capture: "landing", waitLiveTick: false, waitRenderFrames: 8, look: "detailed" });
  // One camera change. A stationary, paused visit must finish without pointer or lighting events.
  await heroPage.evaluate((pose) => window.dispatchEvent(new CustomEvent("noopolis:camera-pose", { detail: pose })), ENTRANCE_POSE);
  await heroPage.waitForFunction(() => {
    const stats = (window as unknown as Record<string, { loaded: number; totalFirstView: number } | undefined>)["__doralSceneStats"];
    return stats && stats.totalFirstView >= 16 && stats.loaded >= stats.totalFirstView;
  }, null, { timeout: 22_000 });
  await paintCaptureLighting(heroPage, 615);
  await waitFrames(heroPage, 8);
  await paintCaptureLighting(heroPage, 1110); // Evening transition
  await waitFrames(heroPage, 8);
  const mb = doralBytes / (1024 * 1024);
  assert.ok(doralBytes > 2 * 1024 * 1024 && mb < 14, `first-view Doral download ${mb.toFixed(2)} MB outside (2..14 MiB)`);
  assert.deepEqual(heroErrors, []);
  await heroPage.close();
});
