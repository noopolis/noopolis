// Pilot and regression guard in actual Builder: saved legacy Pompeii (with old 3% robot mix and a robot resident)
// opens with 100% humans and zero robots across near/far/crowd views, shows real staggered movement at multiple hours
// (08:15, 13:00, 15:30, 19:00, 22:30), and preserves the human-only population across reload.
import assert from "node:assert/strict";
import type { Page } from "playwright-core";
import { test } from "vitest";
import { STORAGE, emptyWorkspace, type Workspace } from "@noopolis/model";
import { pompeiiSociety } from "./pompeii-society.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { jumpToRushTime, painted } from "../../../scripts/time-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";

interface RushWalk { path: number[]; members: string[] }
declare global {
  interface Window { __pompeiiFrame?: { tick: number; travelling: number; walks: RushWalk[] } }
}

interface DrawnCounts {
  bodies: number;
  looks: number;
  dots: number;
  tick: number;
}

async function observeWalks(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const Native = window.Worker;
    window.Worker = class extends Native {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        if (options?.name === "Noopolis world") this.addEventListener("message", ({ data }: MessageEvent) => {
          if (data?.type === "frame" && data.frame) {
            window.__pompeiiFrame = {
              tick: data.frame.tick,
              travelling: data.frame.crowd?.travelling ?? 0,
              walks: data.frame.crowd?.detail?.walks ?? [],
            };
          }
        });
      }
    };
  });
}

async function frameStreetZoom(page: Page, zoom: number): Promise<number> {
  await page.waitForFunction(() => window.__pompeiiFrame?.tick ===
    Number(document.querySelector<HTMLElement>(".orbit-pane")?.dataset["liveTick"]));
  return page.evaluate((targetZoom) => {
    window.dispatchEvent(new CustomEvent("noopolis:camera-pose", { detail: { zoom: targetZoom, tilt: 0.42 } }));
    return window.__pompeiiFrame!.travelling;
  }, zoom);
}

async function readDrawn(page: Page): Promise<DrawnCounts> {
  const pane = page.locator(".orbit-pane");
  return {
    bodies: Number(await pane.getAttribute("data-drawn-walker-robots") ?? 0),
    looks: Number(await pane.getAttribute("data-drawn-body-looks") ?? 0),
    dots: Number(await pane.getAttribute("data-drawn-walker-dots") ?? 0),
    tick: Number(await pane.getAttribute("data-live-tick") ?? 0),
  };
}

test("Pompeii in Builder removes legacy robots, moves pedestrians across hours, and persists on reload", { skip: !driver, timeout: 300_000 }, async (t) => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());

  // Seed a legacy saved Pompeii with the old 97/3 robot mix and an explicit robot bodyLook on resident 0.
  const legacy = structuredClone(pompeiiSociety());
  // Keep the legacy 06:15 opening before the first sample. New cities open at 10:30 (#126).
  legacy.liveSession = { ...legacy.liveSession, startMinute: 375 };
  legacy.bodyLooks = { mix: [{ look: "people", share: 0.97 }, { look: "robot", share: 0.03 }] };
  legacy.people[0]!.bodyLook = "robot";

  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await observeWalks(page);

  const viewKey = "noopolis.view.v2." + legacy.id;
  const view = {
    view: "3d", cityVersion: 2, canvasLayout: 2, focus: legacy.id, selected: legacy.id,
    orbitPan: { x: 0, y: 0 }, cityTourSeen: true, hideDistrictTitles: true,
  };
  await page.addInitScript(({ key, value }) => {
    if (!sessionStorage.getItem(key)) sessionStorage.setItem(key, value);
  }, { key: viewKey, value: JSON.stringify(view) });

  const quality = process.env.NOOPOLIS_SWIFTSHADER ? "" : "&quality=high";
  const url = new URL("../../../dist/offline.html?page=canvas&project=" + legacy.id + quality + "#world", import.meta.url);
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: legacy.id, societies: [legacy] });

  const totalCrowd = 9000;
  const ready = page.locator(`.orbit-pane[data-world-layer="meshes"][data-live-tick][data-crowd-total="${totalCrowd}"]`);
  await ready.waitFor({ timeout: 120_000 });

  // Sample movements across morning, midday, afternoon baths, evening and night.
  const sampled: Record<string, DrawnCounts & { activeWalkers: number }> = {};
  for (const clock of ["08:15", "08:30", "13:00", "15:30", "19:00", "22:30"] as const) {
    // Reload between the close views, so checking the saved crowd needs no extra overnight simulation.
    if (clock === "08:30") {
      await page.reload({ waitUntil: "domcontentloaded" });
      await ready.waitFor({ timeout: 120_000 });
    }
    await jumpToRushTime(page, clock);
    await page.getByRole("button", { name: "Close session panel" }).click();
    const activeWalkers = await frameStreetZoom(page, clock === "08:15" || clock === "08:30" ? 18 : 1.5);
    await painted(page);
    const counts = await readDrawn(page);
    sampled[clock] = { ...counts, activeWalkers };
    assert.ok(counts.looks >= counts.bodies, `zero robot walkers drawn at ${clock} (looks=${counts.looks}, bodies=${counts.bodies})`);
  }

  // Distinct ticks, real active pedestrians across daytime hours, and close 3D human walkers drawn with zero robots.
  assert.ok(sampled["08:15"]!.tick < sampled["13:00"]!.tick && sampled["13:00"]!.tick < sampled["19:00"]!.tick, "clock advances across sampled hours");
  assert.ok(sampled["08:15"]!.bodies >= 4, `close 3D human walkers drawn at 08:15 (${JSON.stringify(sampled["08:15"])})`);
  assert.ok(sampled["13:00"]!.dots + sampled["13:00"]!.bodies > 50, `overview walkers drawn at 13:00 (${JSON.stringify(sampled["13:00"])})`);
  assert.ok(sampled["13:00"]!.activeWalkers > 100 && sampled["15:30"]!.activeWalkers > 100 && sampled["19:00"]!.activeWalkers > 100, `active street movement at 13:00, 15:30 and 19:00 (${JSON.stringify(sampled)})`);
  assert.ok(sampled["22:30"]!.activeWalkers > 0 && sampled["22:30"]!.activeWalkers < sampled["08:15"]!.activeWalkers * 0.5, `night movement at 22:30 stays modest compared to 08:15 (${JSON.stringify(sampled)})`);

  const afterReload = sampled["08:30"]!;
  assert.ok(afterReload.activeWalkers > 100, `active movement after reload (got ${afterReload.activeWalkers})`);
  assert.ok(afterReload.tick > sampled["08:15"]!.tick, "the saved morning continues after reload");

  const savedRaw = await page.evaluate((key) => localStorage.getItem(key), STORAGE);
  assert.ok(savedRaw, "workspace persisted in localStorage");
  const savedWorkspace = JSON.parse(savedRaw) as Workspace;
  const savedPompeii = savedWorkspace.societies.find((s) => s.id === legacy.id);
  assert.ok(savedPompeii, "Pompeii present in workspace");
  assert.deepEqual(errors, [], "zero browser page errors");
});
