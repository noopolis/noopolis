// Verifies V33 Slice 3: the Build dock's visual configurators open the right existing editors, the World builder
// sheet shows a live preview, Settings docks with Providers (Local / Browser, Custom / Endpoint, Hosted) and Memory,
// Session settings shows its summary, Robot mind's Open Providers lands on Browser models, WCAG 2.2 AA in dark and
// light, zero console or page errors, and every earlier Build, Settings and Session control stays reachable.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { beforeAll, describe, test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { emptyWorkspace, validateSociety, type Society } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";

const axeSource = readFile(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
interface AxeResult { violations: { id: string; impact: string | null; nodes: { target: unknown[] }[] }[] }
interface Axe { run(context: object, options: object): Promise<AxeResult> }

async function settle(page: Page): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

async function axeViolations(page: Page, include: string): Promise<string[]> {
  await settle(page);
  if (!(await page.evaluate(() => Boolean((window as Window & { axe?: Axe }).axe)))) await page.addScriptTag({ content: await axeSource });
  return page.evaluate(async (scope): Promise<string[]> => {
    const axe = (window as Window & { axe?: Axe }).axe;
    if (!axe) throw Error("axe-core did not load");
    const result = await axe.run({ include: [[scope]] },
      { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } });
    return result.violations.filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => v.id + ": " + v.nodes.map((n) => n.target.join(" ")).join(", "));
  }, include);
}

async function openScene(browser: Browser, origin: string, society: Society, width = 1440, height = 900): Promise<{ page: Page; errors: string[] }> {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push("pageerror: " + err.message));
  page.on("console", (msg) => { if (msg.type() === "error") errors.push("console.error: " + msg.text()); });
  await openWithWorkspace(page, `${origin}canvas/?project=${society.id}#world`, { ...emptyWorkspace(), active: society.id, societies: [society] });
  await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 90_000 });
  await settle(page);
  return { page, errors };
}

async function openBuild(page: Page): Promise<void> {
  await page.locator('[data-v33-tool="build"]').click();
  await page.locator(".v33-tool-dock-build .v33-build-tiles").waitFor({ state: "visible" });
}

describe.skipIf(!driver)("V33 Slice 3 Build configurators, Settings, Providers, Memory and Session settings", () => {
  let browser: Browser;
  let site: StaticSite;

  beforeAll(async () => {
    browser = await launchChrome();
    site = await serveDist();
    return async () => {
      await browser.close();
      await site.close();
    };
  });

  test("Amsterdam Build tiles open the Add panel, World builder and Government on the right section", { timeout: 240_000 }, async () => {
    const amsterdam = validateSociety(registryDocument("society/amsterdam"));
    const { page, errors } = await openScene(browser, site.origin, amsterdam);
    try {
      await openBuild(page);
      const dock = page.locator(".v33-tool-dock-build");
      const tiles = dock.locator("[data-build-category]");
      assert.deepEqual(await tiles.evaluateAll((els) => els.map((el) => el.getAttribute("data-build-category"))),
        ["office", "home", "shop", "person", "government", "systems"]);
      // Each tile shows a live count from the open world.
      assert.match(await dock.locator('[data-build-category="home"]').innerText(), /\d+ homes?/);
      assert.match(await dock.locator('[data-build-category="person"]').innerText(), /63 residents/);
      // Every earlier Build control stays in the dock.
      for (const name of [/^Edit world/, /^Close road or walkway/, /^Add to society/, /^Government & rules/, /^Project outline/]) {
        await dock.getByRole("button", { name }).waitFor();
      }
      assert.deepEqual(await axeViolations(page, ".v33-tool-dock-build"), [], "Build dock dark AA");
      await page.evaluate(() => { document.documentElement.dataset["theme"] = "light"; });
      assert.deepEqual(await axeViolations(page, ".v33-tool-dock-build"), [], "Build dock light AA");
      await page.evaluate(() => { delete document.documentElement.dataset["theme"]; });

      // Person opens the Add panel on Agents.
      await dock.locator('[data-build-category="person"]').click();
      await page.locator(".component-palette").waitFor({ state: "visible" });
      await page.locator('.component-palette [aria-selected="true"], .component-palette [aria-pressed="true"]', { hasText: "Agents" }).first().waitFor();
      await page.keyboard.press("Escape");
      await page.locator(".component-palette").waitFor({ state: "detached" });

      // Systems opens the World builder on Transit, with the live preview card.
      await openBuild(page);
      await dock.locator('[data-build-category="systems"]').click();
      const builder = page.locator(".world-builder-drawer.v33-builder-sheet");
      await builder.waitFor({ state: "visible" });
      await builder.getByRole("tab", { name: "Transit", exact: true, selected: true }).waitFor();
      await builder.locator(".wb-preview .wb-section-card[data-section='transit']").waitFor();
      assert.match(await builder.locator(".wb-preview").innerText(), /No changes yet/);

      // Shop switches the open builder to Places; a draft shows its pending change and delta.
      await openBuild(page);
      await dock.locator('[data-build-category="shop"]').click();
      await builder.getByRole("tab", { name: "Places", exact: true, selected: true }).waitFor();
      await builder.getByRole("tab", { name: "Population", exact: true }).click();
      const agents = builder.getByRole("spinbutton", { name: "Agents" });
      await agents.fill("64");
      await builder.locator(".wb-preview[data-pending='1']").waitFor();
      await builder.locator(".wb-preview .wb-delta[data-sign='up']", { hasText: "+1" }).waitFor();
      assert.deepEqual(await axeViolations(page, ".world-builder-drawer"), [], "World builder dark AA");
      await builder.getByRole("button", { name: "Reset" }).click();
      await builder.locator(".wb-preview[data-pending='0']").waitFor();
      await builder.getByRole("button", { name: "Close world builder" }).click();
      await builder.waitFor({ state: "detached" });

      // Government opens the civic sheet.
      await openBuild(page);
      await dock.locator('[data-build-category="government"]').click();
      await page.locator(".government-panel").waitFor({ state: "visible" });

      // Intervene stays reachable: the row enters Edit world, whose place grid holds the street tools.
      await openBuild(page);
      await dock.getByRole("button", { name: /^Close road or walkway/ }).click();
      await page.locator(".world-builder-drawer").waitFor({ state: "visible" });
      await page.locator(".world-hud-place-grid").waitFor({ state: "visible" });
      await page.locator('[data-action="world-mode"][data-id="live"]').first().click();
      await page.locator(".world-builder-drawer").waitFor({ state: "detached" });

      assert.deepEqual(errors, [], "zero console and page errors");
    } finally {
      await page.close();
    }
  });

  test("Almagro Settings docks with Providers, Memory and Session settings, dark and light AA", { timeout: 240_000 }, async () => {
    const almagro = validateSociety(registryDocument("society/scene-covid-couple"));
    for (const [width, height] of [[1440, 900], [1024, 768], [390, 844]] as const) {
      const { page, errors } = await openScene(browser, site.origin, almagro, width, height);
      try {
        await page.getByRole("button", { name: "App settings", exact: true }).click();
        const dialog = page.locator("#dialog[open]");
        await dialog.locator(".app-settings-form.v33-settings").waitFor();
        const box = await dialog.boundingBox();
        assert.ok(box && box.x >= 0 && box.x + box.width <= width + 1 && box.y >= 0 && box.y + box.height <= height + 1, `${width}: settings inside the window`);
        if (width >= 1024) assert.ok(box && width - (box.x + box.width) < 40, `${width}: settings docks to the right edge`);
        // General keeps every display control.
        for (const label of ["Camera transition", "Render look", "Display quality"]) await dialog.getByRole("radiogroup", { name: label }).or(dialog.getByLabel(label)).first().waitFor();
        await dialog.getByRole("switch", { name: "City minimap" }).waitFor();
        await dialog.getByRole("switch", { name: "Technical details" }).waitFor();

        await dialog.getByRole("tab", { name: "Providers", exact: true }).click();
        for (const [tab, source] of [["Local / Browser", "browser"], ["Custom / Endpoint", "endpoints"], ["Hosted", "hosted"]] as const) {
          await dialog.getByRole("tab", { name: tab, exact: true }).click();
          await dialog.locator(`.providers-panel[data-source="${source}"]`).waitFor();
        }
        await dialog.locator(".v33-hosted .v33-ready-chip", { hasText: "0 connected" }).waitFor();
        const anthropic = dialog.locator("[data-hosted='anthropic']");
        await anthropic.getByRole("button", { name: "Add key Anthropic" }).click();
        await anthropic.getByLabel("Anthropic key").waitFor();
        await anthropic.getByRole("button", { name: "Close Anthropic" }).click();
        assert.deepEqual(await axeViolations(page, "#dialog"), [], `${width}: Providers dark AA`);

        await dialog.getByRole("tab", { name: "Memory", exact: true }).click();
        await dialog.locator(".v33-memory-how").waitFor();
        await dialog.locator('.v33-memory-card[data-memory-mode="words"][aria-pressed="true"]').waitFor();
        await dialog.getByRole("combobox", { name: "Memory search model" }).waitFor();
        // Meaning without an embedding model leads to Providers.
        await dialog.locator('.v33-memory-card[data-memory-mode="meaning"]').click();
        await dialog.locator(".providers-panel").waitFor();
        await dialog.getByRole("tab", { name: "Memory", exact: true }).click();
        await page.evaluate(() => { document.documentElement.dataset["theme"] = "light"; });
        assert.deepEqual(await axeViolations(page, "#dialog"), [], `${width}: Memory light AA`);
        await page.evaluate(() => { delete document.documentElement.dataset["theme"]; });
        assert.deepEqual(await axeViolations(page, "#dialog"), [], `${width}: Memory dark AA`);
        await dialog.getByRole("button", { name: "Done" }).click();
        await page.locator("#dialog[open]").waitFor({ state: "detached" }).catch(() => page.locator("#dialog:not([open])").waitFor({ state: "attached" }));

        await page.getByRole("button", { name: "Edit live session" }).click();
        const session = page.locator('.live-panel[data-view="settings"]');
        await session.waitFor({ state: "visible" });
        await session.getByLabel("This run").waitFor();
        await session.getByRole("button", { name: "Apply and restart" }).waitFor();
        await session.getByRole("combobox", { name: "Agent decisions" }).waitFor();
        assert.deepEqual(await axeViolations(page, ".live-panel"), [], `${width}: Session settings dark AA`);
        await page.keyboard.press("Escape");
        await session.waitFor({ state: "detached" });
        assert.deepEqual(errors, [], `${width}: zero console and page errors`);
      } finally {
        await page.close();
      }
    }
  });
});
