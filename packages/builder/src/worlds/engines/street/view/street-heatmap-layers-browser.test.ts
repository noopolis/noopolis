// Headless browser test for Transit and Activity heatmap toggles in the Map layers picker,
// including non-empty overlay pixels, legends, persistence across live/paused states, and jump behavior.
import assert from "node:assert/strict";
import { test } from "vitest";
import type { Page } from "playwright-core";
import { emptyWorkspace, projectPopulation, resolvePopulationGroups } from "@noopolis/model";
import { populations } from "../../../core/index.ts";
import { amsterdamSociety } from "../../../../simulation/cities/index.ts";
import { driver, launchChrome } from "../../../../../scripts/chrome-driver.ts";
import { painted } from "../../../../../scripts/time-driver.ts";
import { openWithWorkspace } from "../../../../../scripts/workspace-driver.ts";

const appUrl = new URL("../../../../../dist/offline.html", import.meta.url);

async function overlayStats(page: Page): Promise<{ nonEmpty: number; coveragePct: number }> {
  return page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>(".traffic-heatmap-canvas");
    if (!canvas || canvas.hidden || canvas.width === 0 || canvas.height === 0) return { nonEmpty: 0, coveragePct: 0 };
    const ctx = canvas.getContext("2d");
    if (!ctx) return { nonEmpty: 0, coveragePct: 0 };
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let nonEmpty = 0;
    let tinted = 0;
    let sampled = 0;
    for (let i = 3; i < data.length; i += 16) {
      sampled++;
      const a = data[i] ?? 0;
      if (a > 8) nonEmpty++;
      if (a >= 32) tinted++;
    }
    return { nonEmpty, coveragePct: sampled > 0 ? (tinted / sampled) * 100 : 0 };
  });
}

test("amsterdam: Transit and Activity heatmaps toggle on/off, paint pixels, and hold through a jump", {
  skip: !driver,
  timeout: 180_000,
}, async (t) => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const project = amsterdamSociety();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, offline: true });
  await page.emulateMedia({ colorScheme: "dark" });
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  t.onTestFinished(async () => { await page.close(); assert.deepEqual(errors, []); });

  const url = new URL(appUrl);
  url.searchParams.set("page", "canvas");
  url.searchParams.set("project", project.id);
  if (!process.env.NOOPOLIS_SWIFTSHADER) url.searchParams.set("quality", "high");
  url.hash = "world";
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });

  const pane = page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]');
  // The opening preview can finish its entire jump between paints. Exercise the full city and its progress frames.
  const population = projectPopulation(project, populations.preset);
  assert.ok(population);
  const total = resolvePopulationGroups(population).reduce((sum, group) => sum + group.count, 0);
  await pane.and(page.locator(`[data-crowd-total="${total}"]`)).waitFor({ timeout: 90_000 });
  await page.locator('.live-dock[aria-busy="false"]').waitFor({ timeout: 60_000 });
  await painted(page);

  const layersTrigger = page.getByRole("button", { name: "Map layers", exact: true });
  const clickLayers = async () => {
    await page.locator(".map-dock").hover();
    await layersTrigger.click();
  };
  const transitToggle = page.getByRole("button", { name: "Show transit heatmap", exact: true });
  const activityToggle = page.getByRole("button", { name: "Show activity heatmap", exact: true });

  // Initially no heatmap overlay is shown.
  assert.equal(await pane.getAttribute("data-show-transit"), "false");
  assert.equal(await pane.getAttribute("data-show-activity"), "false");
  assert.equal((await overlayStats(page)).nonEmpty, 0);

  // 1. Toggle Transit ON and verify data attribute, legend, and non-empty overlay pixels.
  await clickLayers();
  await transitToggle.waitFor({ state: "visible" });
  await transitToggle.click();
  await clickLayers();
  await page.locator('.orbit-pane[data-show-transit="true"]').waitFor();
  await painted(page);

  assert.equal(await pane.getAttribute("data-heatmap-layers"), "transit");
  assert.equal(await page.locator('[data-legend-section="transit"]').isVisible(), true);
  assert.equal(await page.locator('[data-legend-section="activity"]').isVisible(), false);
  const transitStats = await overlayStats(page);
  assert.ok(transitStats.nonEmpty > 50, `expected non-empty Transit heatmap pixels, got ${transitStats.nonEmpty}`);

  // 2. Toggle Transit OFF and verify overlay disappears.
  await clickLayers();
  await transitToggle.click();
  await clickLayers();
  await page.locator('.orbit-pane[data-show-transit="false"]').waitFor();
  await painted(page);
  assert.equal(await page.locator(".traffic-heatmap-canvas").isVisible(), false);
  assert.equal((await overlayStats(page)).nonEmpty, 0);

  // 3. Toggle Activity ON and verify data attribute, legend, and visible density-field coverage (>= 4% of canvas).
  await clickLayers();
  await activityToggle.click();
  await clickLayers();
  await page.locator('.orbit-pane[data-show-activity="true"]').waitFor();
  await painted(page);

  assert.equal(await pane.getAttribute("data-heatmap-layers"), "activity");
  assert.equal(await page.locator('[data-legend-section="activity"]').isVisible(), true);
  assert.equal(await page.locator('[data-legend-section="transit"]').isVisible(), false);
  const activityStats = await overlayStats(page);
  assert.ok(activityStats.nonEmpty > 50, `expected non-empty Activity heatmap pixels, got ${activityStats.nonEmpty}`);
  assert.ok(activityStats.coveragePct >= 4, `expected Activity density field to tint >= 4% of viewport, got ${activityStats.coveragePct.toFixed(2)}%`);

  // 4. Trigger a jump while Activity is enabled: the jump must show Activity (not override with Traffic) and keep it on after.
  await page.getByRole("button", { name: "Show full timeline", exact: true }).click();
  await page.locator(".timeline-drawer").waitFor({ state: "visible" });
  await page.getByRole("button", { name: "12:30", exact: true }).click();
  await page.locator('.orbit-pane[data-traffic-jump="coarse"]').waitFor({ timeout: 20_000 });
  await painted(page);

  assert.equal(await pane.getAttribute("data-heatmap-layers"), "activity");
  assert.equal(await page.locator('[data-legend-section="activity"]').isVisible(), true);
  assert.equal(await page.locator('[data-legend-section="traffic"]').isVisible(), false);
  const jumpStats = await overlayStats(page);
  assert.ok(jumpStats.coveragePct >= 4, `expected Activity density field during jump >= 4%, got ${jumpStats.coveragePct.toFixed(2)}%`);

  // Stop jump and verify Activity remains on until switched off.
  // The progress text beside the button moves it a few pixels each frame, so on a slow renderer the jump ends before
  // the button holds still. `force` keeps the real mouse click and only drops that wait.
  await page.locator(".traffic-jb-stop").click({ force: true });
  await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached", timeout: 30_000 });
  await page.waitForFunction(() => !document.querySelector<HTMLElement>(".orbit-pane")?.dataset["trafficJump"], undefined, { timeout: 10_000 });
  await painted(page);

  assert.equal(await pane.getAttribute("data-show-activity"), "true");
  assert.equal(await pane.getAttribute("data-heatmap-layers"), "activity");
  const afterJumpStats = await overlayStats(page);
  assert.ok(afterJumpStats.coveragePct >= 4, `Activity layer must stay visible after jump (${afterJumpStats.coveragePct.toFixed(2)}%)`);

  // Turn Activity OFF and verify overlay disappears.
  await clickLayers();
  await activityToggle.click();
  await clickLayers();
  await page.locator('.orbit-pane[data-show-activity="false"]').waitFor();
  await painted(page);
  assert.equal(await page.locator(".traffic-heatmap-canvas").isVisible(), false);
  assert.equal((await overlayStats(page)).nonEmpty, 0);
});
