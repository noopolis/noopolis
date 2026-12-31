// Guards Timeline Variant 1C (scrubber-first jump deck + 4 tracks + now card), unified Map Layers picker,
// Traffic Heatmap 2A dual ribbons + coarse jump view + 0.6s handoff, and <50ms frame budget at 60x.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { test } from "vitest";
import { emptyWorkspace } from "@noopolis/model";
import { amsterdamSociety, berlinSociety } from "../../simulation/cities/index.ts";
import { cityLimit, driver, launchChrome, softwareGl } from "../../../scripts/chrome-driver.ts";
import { painted } from "../../../scripts/time-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";

const SHOT_DIR = process.env["NOOPOLIS_SHOT_DIR"];
const benchmarks = process.env["NOOPOLIS_BENCHMARKS"] === "1";

const CITIES = [
  { slug: "amsterdam", make: amsterdamSociety },
  { slug: "berlin", make: berlinSociety },
] as const;

for (const city of CITIES) {
  test(`${city.slug}: Timeline 1C, Map Layers picker, Traffic heatmap at 08:00 and coarse jump, and 60x frame budget`, {
    skip: !driver,
    timeout: cityLimit(180_000),
  }, async (t) => {
    const browser = await launchChrome();
    t.onTestFinished(() => browser.close());
    const project = city.make();
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, offline: true });
    await page.emulateMedia({ colorScheme: "dark" });
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    const url = new URL("../../../dist/offline.html?page=canvas&project=" + project.id + (softwareGl ? "" : "&quality=high") + "#world", import.meta.url);
    await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });

    const pane = page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]');
    await pane.waitFor({ timeout: 60_000 });
    await page.locator('.live-dock[aria-busy="false"]').waitFor({ timeout: 60_000 });
    await painted(page);

    // Ensure we are at 08:00 full detail (jump to 08:00 if needed, then pause cleanly at 08:00).
    const expandBtn = page.getByRole("button", { name: "Show full timeline", exact: true });
    await expandBtn.waitFor({ state: "visible" });
    await expandBtn.click();
    await page.locator(".timeline-drawer").waitFor({ state: "visible" });
    await painted(page);

    const currentClock = (await page.locator(".tl-clock").textContent())?.trim() ?? "";
    if (!/^08:0\d/.test(currentClock)) {
      await page.getByRole("button", { name: "Collapse timeline", exact: true }).click();
      await page.getByRole("button", { name: "Show session activity" }).click();
      await page.locator(".activity-time-chip").click();
      await page.getByLabel("Target time").fill("08:00");
      await page.getByRole("button", { name: "Jump", exact: true }).click();
      await page.waitForFunction(() => {
        const dock = document.querySelector<HTMLElement>(".live-dock");
        const txt = dock?.querySelector(".live-time")?.textContent ?? "";
        return dock?.getAttribute("aria-busy") === "false" && /^08:0\d/.test(txt);
      }, undefined, { timeout: 120_000 });
      await page.getByRole("button", { name: "Close session panel" }).click();
      await page.waitForFunction(() => !document.querySelector<HTMLElement>(".orbit-pane")?.dataset["trafficJump"], undefined, { timeout: 10_000 });
      await expandBtn.click();
      await page.locator(".timeline-drawer").waitFor({ state: "visible" });
    }

    // Verify Timeline 1C rows and Now card are rendered.
    assert.equal(await page.locator(".tl-hero-rail").isVisible(), true);
    assert.equal(await page.getByTitle("Values at the playhead", { exact: true }).isVisible(), true);
    assert.equal(await page.locator(".tl-track-row").count(), 4);

    // Toggle Traffic layer via unified Map Layers picker.
    await page.locator(".map-dock").hover();
    const layersTrigger = page.getByRole("button", { name: "Map layers", exact: true });
    await layersTrigger.click();
    const trafficToggle = page.getByRole("button", { name: "Show traffic heatmap", exact: true });
    await trafficToggle.waitFor({ state: "visible" });
    await trafficToggle.click();
    await page.locator('.orbit-pane[data-show-traffic="true"]').waitFor();
    await layersTrigger.click();
    await painted(page);

    assert.equal(await page.locator(".traffic-legend-card").isVisible(), true);
    assert.equal(await page.locator(".traffic-heatmap-canvas").isVisible(), true);

    if (SHOT_DIR) {
      mkdirSync(SHOT_DIR, { recursive: true });
      await page.screenshot({ path: path.join(SHOT_DIR, `${city.slug}-0800-full-timeline-traffic.png`) });
    }

    if (benchmarks) {
      // Measure traffic heatmap draw time at 60x speed (opt-in benchmark: <50 ms per draw task).
      await page.getByRole("region", { name: "Expanded timeline" }).getByRole("radio", { name: /60×/ }).click();
      const playBtn = page.getByRole("button", { name: "Play live simulation", exact: true });
      if (await playBtn.count()) await playBtn.click();
      const budget = await page.evaluate(async () => {
        const longTasks: number[] = [];
        const drawMs: number[] = [];
        const obs = new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) longTasks.push(entry.duration);
        });
        try { obs.observe({ type: "longtask", buffered: false }); } catch { /* ignore unsupported */ }
        const startTick = Number(document.querySelector<HTMLElement>(".live-dock")?.dataset["liveTick"] ?? "0");
        await new Promise<void>((resolve) => {
          let frames = 0;
          const step = (): void => {
            frames++;
            const d = Number(document.querySelector<HTMLElement>(".orbit-pane")?.dataset["trafficDrawMs"] ?? "0");
            if (Number.isFinite(d) && d > 0) drawMs.push(d);
            const curTick = Number(document.querySelector<HTMLElement>(".live-dock")?.dataset["liveTick"] ?? "0");
            if (curTick >= startTick + 3 || frames >= 45) resolve();
            else requestAnimationFrame(step);
          };
          requestAnimationFrame(step);
        });
        obs.disconnect();
        return {
          maxDrawMs: drawMs.length ? Math.max(...drawMs) : 0,
          maxTaskMs: longTasks.length ? Math.max(...longTasks) : 0,
          countOver50: longTasks.filter((d) => d > 50).length,
        };
      });
      console.log(`[frame-budget:${city.slug}] maxDrawMs=${budget.maxDrawMs.toFixed(2)}ms maxLongTaskMs=${budget.maxTaskMs.toFixed(1)}ms over50=${budget.countOver50}`);
      assert.ok(budget.maxDrawMs < 50, `${city.slug}: traffic draw exceeded 50ms (${budget.maxDrawMs.toFixed(2)}ms)`);
      assert.ok(budget.maxTaskMs <= 80, `${city.slug}: observed unexpected long task ${budget.maxTaskMs.toFixed(1)}ms at 60x`);
    }

    // Pause before initiating a coarse jump so we can capture the mid-jump coarse view deterministically.
    const pauseBtn = page.getByRole("button", { name: "Pause live simulation", exact: true });
    if (await pauseBtn.count()) await pauseBtn.click();

    // Turn manual Traffic toggle OFF to verify coarse jump auto-enables Traffic heatmap as main view and fades back on settle.
    await layersTrigger.click();
    await trafficToggle.click();
    await layersTrigger.click();
    await page.locator('.orbit-pane[data-show-traffic="false"]').waitFor();

    // Trigger coarse jump to 12:30 and verify coarse state + jump banner + heatmap canvas visible mid-jump.
    await page.getByRole("button", { name: "12:30", exact: true }).click();
    await page.locator('.orbit-pane[data-traffic-jump="coarse"]').waitFor({ timeout: 20_000 });
    await page.locator(".traffic-jump-banner").waitFor({ state: "visible", timeout: 10_000 });
    await page.waitForFunction(() => {
      const fill = document.querySelector<HTMLElement>(".traffic-jb-fill");
      return parseFloat(fill?.style.width ?? "0") >= 10;
    }, undefined, { timeout: 15_000 });
    await painted(page);

    assert.equal(await page.locator(".traffic-heatmap-canvas").isVisible(), true);
    if (SHOT_DIR) {
      await page.screenshot({ path: path.join(SHOT_DIR, `${city.slug}-coarse-jump.png`) });
    }

    // Stop the jump mid-way via "Stop here" and verify clean handoff back to full detail.
    await page.locator(".traffic-jb-stop").click();
    await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached", timeout: 30_000 });
    await page.waitForFunction(() => !document.querySelector<HTMLElement>(".orbit-pane")?.dataset["trafficJump"], undefined, { timeout: 10_000 });
    await painted(page);

    assert.equal(await page.locator(".traffic-jump-banner").isVisible(), false);
    assert.equal(await page.locator(".traffic-heatmap-canvas").isVisible(), false);
    assert.deepEqual(errors, []);
  });
}
