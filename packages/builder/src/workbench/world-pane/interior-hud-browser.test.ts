// Verifies that normal interior opening shows only compact interior controls (trail/title, Chat, floor stepper, close)
// without the obsolete world overview clutter (duplicate title, KPIs/stats, credits, trends, Live/Edit switch, toolbar),
// while preserving pointer/touch floor change and close, plus intentional access to Trends (Measure) and Edit world (Build).
import assert from "node:assert/strict";
import { test } from "vitest";
import { emptyWorkspace, validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist } from "../../../scripts/static-site-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";

const opts = { skip: !driver, timeout: 120_000 };

async function openProject(
  browser: import("playwright-core").Browser,
  origin: string,
  docId: string,
  viewport: { width: number; height: number },
  hasTouch: boolean,
): Promise<import("playwright-core").Page> {
  const society = validateSociety(registryDocument(docId));
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, reducedMotion: "reduce", hasTouch });
  const page = await ctx.newPage();
  await openWithWorkspace(page, origin + "canvas/?project=" + society.id + "#world", {
    ...emptyWorkspace(), active: society.id, societies: [society],
  });
  await page.locator('.orbit-pane[data-world-layer="meshes"]').waitFor({ timeout: 60_000 });
  await page.locator("button[data-close-interior]").waitFor({ state: "visible", timeout: 20_000 });
  return page;
}

async function assertCompactInterior(page: import("playwright-core").Page, phone: boolean, closable = true): Promise<void> {
  for (const hidden of [".world-kpis-block", ".world-hud-actions", ".city-toolbar", ".world-hud-settings-btn", ".world-card > p", ".v33-hud-expand"]) {
    assert.equal(await page.locator(".world-hud " + hidden).first().isVisible().catch(() => false), false, hidden + " must stay hidden on normal interior");
  }
  if (!phone) {
    assert.equal(await page.locator(".world-hud > .orbit-path").isVisible(), true, "breadcrumb stays visible on desktop");
    assert.equal(await page.locator(".world-hud .world-card .canvas-heading").isVisible(), false, "no duplicate title beside breadcrumb");
  } else {
    assert.equal(await page.locator(".world-hud .world-card .canvas-heading").isVisible(), true, "single title stays visible on phone");
  }
  const hudBox = (await page.locator(".world-hud").boundingBox())!;
  assert.ok(hudBox.height < 200, "compact interior HUD stays under 200 px tall (got " + Math.round(hudBox.height) + ")");
  assert.equal(await page.locator(".world-hud-chat-btn").isVisible(), true, "Chat stays reachable");
  if (closable) {
    assert.equal(await page.locator(".floor-stepper").isVisible(), true, "floor stepper stays visible");
    assert.equal(await page.locator("button[data-close-interior]").isVisible(), true, "close interior stays visible");
  }
}

test("Almagro interior hides obsolete overview on desktop and phone, keeps floor/close/Chat and intentional Measure/Build access", opts, async (t) => {
  const site = await serveDist();
  const browser = await launchChrome();
  t.onTestFinished(async () => { await browser.close(); await site.close(); });

  // Desktop: pointer floor change, Chat, intentional Measure > Live trends & Build > Edit world, and close interior.
  const desktop = await openProject(browser, site.origin, "society/scene-covid-couple", { width: 1440, height: 900 }, false);
  try {
    await assertCompactInterior(desktop, false);
    const stepper = desktop.locator(".floor-stepper");
    const floorSelect = stepper.getByRole("combobox", { name: "Building floor" });
    const beforeFloor = await floorSelect.inputValue();
    await stepper.getByRole("button", { name: "Go down one floor" }).click();
    await desktop.waitForFunction((prev) => document.querySelector<HTMLSelectElement>(".floor-stepper select")?.value !== prev, beforeFloor);
    const downFloor = await floorSelect.inputValue();
    assert.equal(Number(downFloor), Number(beforeFloor) - 1, "down button steps one floor lower");
    await stepper.getByRole("button", { name: "Go up one floor" }).click();
    await desktop.waitForFunction((prev) => document.querySelector<HTMLSelectElement>(".floor-stepper select")?.value === prev, beforeFloor);

    // Intentional Measure > Live trends brings KPIs/trends back, then hides again.
    await desktop.locator('[data-v33-tool="measure"]').click();
    await desktop.locator(".v33-tool-dock-measure").getByRole("button", { name: "Live trends" }).click();
    await desktop.locator(".world-kpis-block").waitFor({ state: "visible" });
    await desktop.locator('[data-v33-tool="measure"]').click();
    await desktop.locator(".v33-tool-dock-measure").getByRole("button", { name: "Hide live trends" }).click();
    await desktop.locator(".world-kpis-block").waitFor({ state: "hidden" });

    // Intentional Build > Systems > Public transport opens Edit world and place grid, then Live returns to compact interior.
    await desktop.locator('[data-v33-tool="build"]').click();
    await desktop.locator('.v33-tool-dock-build [data-build-category="systems"]').click();
    await desktop.locator('[data-sys-card="transit"]').click();
    await desktop.locator(".world-hud-place-grid").waitFor({ state: "visible" });
    await desktop.locator('[data-action="world-mode"][data-id="live"]').click();
    await desktop.locator(".world-hud-place-grid").waitFor({ state: "hidden" });

    // Close interior exits cleanly.
    await desktop.locator("button[data-close-interior]").click();
    await desktop.locator("button[data-close-interior]").waitFor({ state: "hidden" });
  } finally {
    await desktop.context().close();
  }

  // Phone: touch tap floor change and close interior.
  const phone = await openProject(browser, site.origin, "society/scene-covid-couple", { width: 390, height: 844 }, true);
  try {
    await assertCompactInterior(phone, true);
    const stepper = phone.locator(".floor-stepper");
    const floorSelect = stepper.getByRole("combobox", { name: "Building floor" });
    const beforeFloor = await floorSelect.inputValue();
    await stepper.getByRole("button", { name: "Go down one floor" }).tap();
    await phone.waitForFunction((prev) => document.querySelector<HTMLSelectElement>(".floor-stepper select")?.value !== prev, beforeFloor);
    assert.equal(Number(await floorSelect.inputValue()), Number(beforeFloor) - 1, "touch down button steps one floor lower");
    await phone.locator("button[data-close-interior]").tap();
    await phone.locator("button[data-close-interior]").waitFor({ state: "hidden" });
  } finally {
    await phone.context().close();
  }
});

test("other interiors (Clank & Slop newsroom and Brewed Awakening, Berlin) also hide obsolete overview", opts, async (t) => {
  const site = await serveDist();
  const browser = await launchChrome();
  t.onTestFinished(async () => { await browser.close(); await site.close(); });

  // Second closable interior: Clank & Slop newsroom, Berlin.
  const newsroom = await openProject(browser, site.origin, "society/scene-clank-and-slop", { width: 1440, height: 900 }, false);
  try {
    await assertCompactInterior(newsroom, false, true);
    await newsroom.locator("button[data-close-interior]").click();
    await newsroom.locator("button[data-close-interior]").waitFor({ state: "hidden" });
  } finally {
    await newsroom.context().close();
  }

  // Fixed-floor interior: Brewed Awakening, Berlin (orbit-path + Chat without close button).
  const society = validateSociety(registryDocument("society/scene-brewed-awakening"));
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const cafe = await ctx.newPage();
  try {
    await openWithWorkspace(cafe, site.origin + "canvas/?project=" + society.id + "#world", {
      ...emptyWorkspace(), active: society.id, societies: [society],
    });
    await cafe.locator('.orbit-pane[data-world-layer="meshes"]').waitFor({ timeout: 60_000 });
    await cafe.locator(".world-hud > .orbit-path").waitFor({ state: "visible", timeout: 20_000 });
    await assertCompactInterior(cafe, false, false);
  } finally {
    await ctx.close();
  }
});
