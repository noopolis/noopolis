// Headless browser test for the agent Routine calendar tab: opens Kemal Yilmaz's Routine tab in Berlin,
// verifies Day timeline and live Now line, switches Day/Month with keyboard navigation, checks axe-core,
// and clicks a block's place to navigate to it.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { test } from "vitest";
import type { Page } from "playwright-core";
import { emptyWorkspace, validateSociety } from "@noopolis/model";
import { berlinSociety } from "../../simulation/cities/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";

const app = new URL("../../../dist/offline.html", import.meta.url);
const axeSource = readFile(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

interface AxeViolation { id: string; impact: string; nodes: string[] }
interface Axe { run(context: object, options: object): Promise<{ violations: { id: string; impact: string | null; nodes: { target: unknown[] }[] }[] }> }

async function axeViolations(page: Page): Promise<AxeViolation[]> {
  await page.evaluate(() => document.fonts.ready);
  await page.addScriptTag({ content: await axeSource });
  return page.evaluate(async (): Promise<AxeViolation[]> => {
    const axe = (window as Window & { axe?: Axe }).axe;
    if (!axe) throw Error("axe-core did not load");
    const result = await axe.run(
      { include: [["#inspector"]] },
      { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } },
    );
    return result.violations
      .filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => ({ id: v.id, impact: v.impact ?? "", nodes: v.nodes.map((n) => n.target.join(" ")) }));
  });
}

test("agent Routine tab shows Day timeline, switches Day/Month, passes axe and navigates when clicking a block place", { skip: !driver, timeout: 120000 }, async (t) => {
  const society = validateSociety(berlinSociety());
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());

  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce", offline: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  t.onTestFinished(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });

  const url = new URL(app);
  url.searchParams.set("page", "canvas");
  url.searchParams.set("project", society.id);
  url.hash = "world";
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: society.id, societies: [society] });
  await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick="0"]').waitFor();

  // Open Kemal Yilmaz from Session activity -> People.
  await page.getByRole("button", { name: "Show session activity" }).click();
  await page.getByRole("tab", { name: /People/ }).click();
  await page.getByRole("button", { name: "Inspect Kemal Yilmaz" }).click();
  await page.locator('#inspector[data-entity="kemal-yilmaz"]').waitFor();

  // Switch to Routine tab: Day view is the default.
  await page.getByRole("button", { name: "More inspector sections" }).click();
  await page.getByRole("menuitem", { name: "Routine", exact: true }).click();
  await page.locator('.routine-panel[data-view="day"]').waitFor();
  await page.locator(".routine-live-card").waitFor();
  await page.locator(".routine-now-line").waitFor();
  assert.ok((await page.locator('.routine-block[data-kind="work"]').count()) >= 1, "Day view shows work blocks");
  assert.ok((await page.locator('.routine-block[data-kind="commute"]').count()) >= 2, "Day view shows commute blocks");
  assert.ok((await page.locator('.routine-block[data-kind="meal"]').count()) >= 1, "Day view shows meal block");
  assert.deepEqual(await axeViolations(page), [], "Day view passes axe-core");

  // Switch to Month view and verify weekday/weekend patterns + keyboard navigation.
  await page.locator("#inspector").getByRole("tab", { name: "Month" }).click();
  await page.locator('.routine-panel[data-view="month"]').waitFor();
  await page.locator('#inspector [role="grid"]').waitFor();
  assert.ok((await page.locator('.routine-day-btn[data-pattern="weekday"]').count()) >= 15, "Month grid marks weekdays");
  assert.ok((await page.locator('.routine-day-btn[data-pattern="weekend"]').count()) >= 4, "Month grid marks weekends");

  const firstDay = page.locator('.routine-day-btn[data-day-index="0"]');
  await firstDay.focus();
  await page.keyboard.press("ArrowRight");
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-day-index")), "1");
  assert.deepEqual(await axeViolations(page), [], "Month view passes axe-core");

  // Return to Day view and click a block's place (Berlin Hauptbahnhof) to navigate to it.
  await page.locator("#inspector").getByRole("tab", { name: "Day" }).click();
  await page.locator('.routine-panel[data-view="day"]').waitFor();
  const placeBtn = page.locator('.routine-place-btn[data-id="hauptbahnhof"]').first();
  await placeBtn.waitFor();
  await placeBtn.click();

  await page.locator('#inspector[data-entity="hauptbahnhof"]').waitFor();
  await page.locator('.orbit-pane[data-city-scope="hauptbahnhof"]').waitFor();
});
