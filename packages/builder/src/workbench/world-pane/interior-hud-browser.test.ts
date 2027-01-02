// Verifies complete removal of the dock below Find | Build | Measure on normal interior open on desktop and phone:
// .world-hud stays hidden, Chat lives in the Place inspector (reachable via top-bar place button even if inspector is
// closed), floor selection lives in the building's stair controls (.floor-landing), interior exit lives in top-bar
// navigation (.v33-interior-exit), and intentional tools (Measure > Live trends, Build > Edit world) stay intact.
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
  await page.locator('.orbit-pane[data-cutaway]:not([data-cutaway=""])').waitFor({ timeout: 20_000 });
  return page;
}

test("Almagro normal interior open shows no dock below Find Build Measure on desktop and phone, relocates floor, chat and exit", opts, async (t) => {
  const site = await serveDist();
  const browser = await launchChrome();
  t.onTestFinished(async () => { await browser.close(); await site.close(); });

  // Desktop
  const desktop = await openProject(browser, site.origin, "society/scene-covid-couple", { width: 1440, height: 900 }, false);
  try {
    assert.equal(await desktop.locator(".world-hud").isVisible(), false, "no card or dock below Find Build Measure on desktop");

    // Floor selection on building controls (.floor-landing).
    const landing = desktop.locator(".floor-landing").first();
    await landing.waitFor({ state: "visible" });
    const floorSelect = landing.getByRole("combobox", { name: "Building floor" });
    const beforeFloor = await floorSelect.inputValue();
    await landing.getByRole("button", { name: "Take stairs down" }).click();
    await desktop.waitForFunction((prev) => document.querySelector<HTMLSelectElement>(".floor-landing select")?.value !== prev, beforeFloor);
    assert.equal(Number(await floorSelect.inputValue()), Number(beforeFloor) - 1, "building stairs down changes floor");
    await floorSelect.selectOption(beforeFloor);
    await desktop.waitForFunction((prev) => document.querySelector<HTMLSelectElement>(".floor-landing select")?.value === prev, beforeFloor);

    // Chat relocated to Place inspector, reachable from top-bar place button even when inspector is closed.
    await desktop.locator(".v33-interior-place").click();
    await desktop.locator('#inspector [data-v33-place-nav="chat"]').waitFor({ state: "visible" });
    await desktop.locator('#inspector [data-v33-place-nav="chat"]').click();
    await desktop.locator(".chat-window").waitFor({ state: "visible" });
    await desktop.locator(".chat-window").getByRole("button", { name: /Close/i }).first().click();
    await desktop.locator(".chat-window").waitFor({ state: "hidden" });

    // Intentional tool: Measure > Live trends still works inside an interior and returns to a clean view.
    await desktop.locator('[data-v33-tool="measure"]').click();
    await desktop.locator(".v33-tool-dock-measure").getByRole("button", { name: "Live trends" }).click();
    await desktop.locator(".world-kpis-block").waitFor({ state: "visible" });
    await desktop.locator('[data-v33-tool="measure"]').click();
    await desktop.locator(".v33-tool-dock-measure").getByRole("button", { name: "Hide live trends" }).click();
    await desktop.locator(".world-hud").waitFor({ state: "hidden" });

    // The tablet header leaves enough room for both the project name and the exit control.
    await desktop.setViewportSize({ width: 800, height: 720 });
    const projectName = await desktop.locator(".v33-project-trigger .project-nameplate").boundingBox();
    const exit = await desktop.locator(".v33-interior-exit").boundingBox();
    const views = await desktop.locator(".v33-topbar .header-picker").boundingBox();
    assert.ok(projectName && projectName.width >= 24, "the project name remains readable");
    assert.ok(exit && views && exit.x + exit.width <= views.x, "Exit stays to the left of the view picker");
    await desktop.locator(".v33-interior-exit").click();
    await desktop.setViewportSize({ width: 1440, height: 900 });
    await desktop.locator('.orbit-pane[data-cutaway=""]').waitFor();
    assert.equal(await desktop.locator(".v33-interior-exit").count(), 0);

    // Follow stays reachable via Find > person > Follow, and returns to clean world on stop.
    await desktop.locator('[data-v33-tool="find"]').click();
    const findDock = desktop.locator(".v33-tool-dock-find");
    await findDock.waitFor({ state: "visible" });
    await findDock.getByLabel("Search people or places").fill("Julián");
    await findDock.getByRole("button", { name: /^Julián/i }).first().click();
    await desktop.locator('#inspector[data-v33-sheet="person"]').waitFor({ state: "visible" });
    const followBtn = desktop.locator("#inspector .v33-sheet-head .inspect-follow-btn").first();
    if (await followBtn.getAttribute("aria-pressed") !== "true") await followBtn.click();
    await desktop.locator(".street-follow").waitFor({ state: "visible" });
    await desktop.locator(".street-follow-stop").click();
    await desktop.locator(".world-hud").waitFor({ state: "hidden" });
    await desktop.locator("#inspector").getByRole("button", { name: /Close/i }).first().click();

    // Intentional tool: Build > Edit world still works and returns to clean world.
    await desktop.locator('[data-v33-tool="build"]').click();
    await desktop.locator('.v33-tool-dock-build [data-build-category="systems"]').click();
    await desktop.locator('[data-sys-card="transit"]').click();
    await desktop.locator(".world-hud-place-grid").waitFor({ state: "visible" });
    await desktop.locator('[data-action="world-mode"][data-id="live"]').click();
    await desktop.locator(".world-hud").waitFor({ state: "hidden" });
  } finally {
    await desktop.context().close();
  }

  // Phone (390x844 touch): no dock below toolbar, no horizontal overflow, touch floor change and exit work.
  const phone = await openProject(browser, site.origin, "society/scene-covid-couple", { width: 390, height: 844 }, true);
  try {
    assert.equal(await phone.locator(".world-hud").isVisible(), false, "no card or dock below Find Build Measure on phone");
    assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "no horizontal overflow on phone");
    const landing = phone.locator(".floor-landing").first();
    await landing.waitFor({ state: "visible" });
    const floorSelect = landing.getByRole("combobox", { name: "Building floor" });
    const beforeFloor = await floorSelect.inputValue();
    await landing.getByRole("button", { name: "Take stairs down" }).tap();
    await phone.waitForFunction((prev) => document.querySelector<HTMLSelectElement>(".floor-landing select")?.value !== prev, beforeFloor);
    assert.equal(Number(await floorSelect.inputValue()), Number(beforeFloor) - 1, "phone touch stairs down changes floor");
    await phone.locator(".v33-interior-exit").tap();
    await phone.locator('.orbit-pane[data-cutaway=""]').waitFor();
  } finally {
    await phone.context().close();
  }
});

test("other interiors (Clank & Slop newsroom and Brewed Awakening, Berlin) also show no dock below toolbar", opts, async (t) => {
  const site = await serveDist();
  const browser = await launchChrome();
  t.onTestFinished(async () => { await browser.close(); await site.close(); });

  const newsroom = await openProject(browser, site.origin, "society/scene-clank-and-slop", { width: 1440, height: 900 }, false);
  try {
    assert.equal(await newsroom.locator(".world-hud").isVisible(), false, "no world-hud dock in Clank & Slop");
    await newsroom.locator(".v33-interior-exit").click();
    await newsroom.locator('.orbit-pane[data-cutaway=""]').waitFor();
  } finally {
    await newsroom.context().close();
  }

  const cafe = await openProject(browser, site.origin, "society/scene-brewed-awakening", { width: 1440, height: 900 }, false);
  try {
    assert.equal(await cafe.locator(".world-hud").isVisible(), false, "no world-hud dock in Brewed Awakening");
    assert.equal(await cafe.locator(".v33-interior-place").isVisible(), true, "top-bar place button reachable on fixed interior");
    assert.equal(await cafe.locator(".v33-interior-exit").count(), 0, "fixed interior shows no exit button");
  } finally {
    await cafe.context().close();
  }
});
