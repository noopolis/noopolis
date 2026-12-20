// The Linked worlds panel (Design-Board v33 bridge) through the real controls: Measure > Systems > Linked simulations
// opens it on Amsterdam unlinked; Introduce reaches the Linked simulations setup; once active the panel names sender,
// receiver and permissions, Observe opens Events, Back returns to the Systems overview, and the receiver card opens
// Berlin, whose panel reads Request until Berlin itself accepts, then Receiving.
import assert from "node:assert/strict";
import { beforeAll, describe, test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { emptyWorkspace, validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";
import { axeViolations, settle } from "./v33-browser-test-support.ts";

async function openBridge(page: Page): Promise<void> {
  await page.locator('[data-v33-tool="measure"]').click();
  await page.locator('[data-measure="systems"]').click();
  const overview = page.getByRole("region", { name: "Systems overview" });
  await overview.locator('[data-sys-field="bridge"]').click();
  await page.getByRole("region", { name: "Linked worlds" }).waitFor({ state: "visible" });
}

describe.skipIf(!driver)("Linked worlds panel", () => {
  let browser: Browser;
  let site: StaticSite;
  beforeAll(async () => {
    browser = await launchChrome();
    site = await serveDist();
    return async () => { await browser.close(); await site.close(); };
  });

  test("Systems overview reaches the link, its setup, Events and the receiving world", { timeout: 600_000 }, async () => {
    const amsterdam = validateSociety(registryDocument("society/amsterdam")), berlin = validateSociety(registryDocument("society/berlin"));
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    try {
      await openWithWorkspace(page, `${site.origin}canvas/?project=${amsterdam.id}#world`, { ...emptyWorkspace(), active: amsterdam.id, societies: [amsterdam, berlin] });
      await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 120_000 });
      await settle(page);
      await openBridge(page);
      const bridge = page.getByRole("region", { name: "Linked worlds" });
      assert.equal(await bridge.getAttribute("data-bridge"), "not-linked");
      assert.equal(await bridge.locator("header strong").innerText(), "Linked worlds · Not linked");
      assert.deepEqual(await bridge.locator("[data-bridge-side] b").allInnerTexts(), ["Sender · Amsterdam", "Receiver · None yet"]);
      assert.ok(await bridge.locator('[data-bridge-step="observe"]').isDisabled());
      assert.ok(await bridge.locator('[data-bridge-step="publish"]').isDisabled());
      assert.equal(await bridge.locator('[data-bridge-step="publish"]').getAttribute("title"), "This build publishes no news across worlds");
      assert.deepEqual(await axeViolations(page, ".v33-bridge"), [], "unlinked AA");

      // Introduce opens the setup; activating it links Amsterdam to Berlin.
      await bridge.locator('[data-bridge-step="introduce"]').click();
      const sheet = page.getByRole("region", { name: "Linked simulations" });
      await sheet.locator('[data-link-update="sample"]').waitFor({ timeout: 120_000 });
      await sheet.getByRole("button", { name: "Activate link" }).click();
      await page.locator('[data-link-sheet="waiting"]').waitFor();
      await sheet.getByRole("button", { name: "Close Linked simulations" }).click();

      // Only asked: until Berlin accepts, nothing reads or writes across.
      await openBridge(page);
      assert.equal(await bridge.locator("header").innerText(), "Linked worlds · Waiting\nShared weather · Every 1 h · One way");
      assert.deepEqual(await bridge.locator("[data-bridge-side] b").allInnerTexts(), ["Sender · Amsterdam", "Receiver · Berlin"]);
      assert.deepEqual(await bridge.locator("[data-sys-field] b").allInnerTexts(), ["None", "None"]);
      assert.equal(await bridge.locator('[data-bridge-side="receiver"]').getAttribute("data-action"), "open-society");
      assert.deepEqual(await axeViolations(page, ".v33-bridge"), [], "active AA");
      // Observe opens the Events console, where receipts show.
      await bridge.locator('[data-bridge-step="observe"]').click();
      await page.locator("[data-events-console]").waitFor({ state: "visible" });
      await page.getByRole("button", { name: "Show events console" }).click();
      // Back returns to the Systems overview.
      await openBridge(page);
      await bridge.getByRole("button", { name: "Back to Systems overview" }).click();
      await page.getByRole("region", { name: "Systems overview" }).waitFor({ state: "visible" });
      await page.getByRole("button", { name: "Close Systems overview" }).click();

      // The receiver card opens Berlin itself, whose panel reads its end of the same link.
      await openBridge(page);
      await bridge.locator('[data-bridge-side="receiver"]').click();
      await page.waitForURL((url) => url.searchParams.get("project") === berlin.id, { timeout: 60_000 });
      await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 120_000 });
      await settle(page);
      await openBridge(page);
      assert.equal(await bridge.locator("header strong").innerText(), "Linked worlds · Request");
      // Berlin's own card opens its end of the link, where only Berlin can accept.
      await bridge.locator('[data-bridge-side="receiver"]').click();
      await sheet.getByRole("button", { name: "Accept weather" }).click();
      await page.locator('[data-link-sheet="receiving"]').waitFor();
      await sheet.getByRole("button", { name: "Close Linked simulations" }).click();
      await openBridge(page);
      assert.equal(await bridge.locator("header strong").innerText(), "Linked worlds · Receiving");
      assert.deepEqual(await bridge.locator("[data-sys-field] b").allInnerTexts(), ["Sender weather only", "Weather values only"]);
      assert.deepEqual(await bridge.locator("[data-bridge-side] b").allInnerTexts(), ["Sender · Amsterdam", "Receiver · Berlin"]);
      assert.equal(await bridge.locator('[data-bridge-side="sender"]').getAttribute("data-id"), amsterdam.id);
      assert.deepEqual(errors, []);
    } finally {
      await page.close();
    }
  });
});
