import assert from "node:assert/strict";
import { test } from "vitest";
import { emptyWorkspace, validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";

test("the Add dock offers every civic place in the skin's names and models, and adds one to the world", { skip: !driver, timeout: 60000 }, async (t) => {
  const society = validateSociety(registryDocument("society/rome"));
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce", offline: true });
  const url = new URL("../../../dist/offline.html", import.meta.url);
  url.searchParams.set("page", "canvas");
  url.searchParams.set("project", society.id);
  url.hash = "world";
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: society.id, societies: [society] });
  await page.locator('.orbit-pane[data-live-tick="0"]').waitFor();
  await page.locator('[data-v33-tool="find"]').click();
  await page.getByRole("button", { name: "Add to world" }).click();
  await page.getByRole("tab", { name: "Places" }).click();
  const entries = page.locator('.palette-entry[data-action="add-place"]');
  assert.equal(await entries.count(), 15);
  const baths = page.locator('.palette-entry[data-action="add-place"][data-id="baths"]');
  assert.match(await baths.textContent() ?? "", /Thermae/);
  // Pictures draw once their card scrolls into view.
  await baths.scrollIntoViewIfNeeded();
  const picture = baths.locator(".model-portrait img");
  await picture.waitFor();
  assert.match(await picture.getAttribute("src") ?? "", /^data:image\/png/);
  await baths.click();
  await page.locator("#toast.show", { hasText: "Thermae added." }).waitFor();
  const saved = await page.evaluate((id) => {
    const raw = localStorage.getItem("noopolis.societies.v1");
    const found: unknown = raw ? JSON.parse(raw) : null;
    return JSON.stringify(found).includes('"buildingUse":"baths"') && JSON.stringify(found).includes(id);
  }, society.id);
  assert.ok(saved, "the new place is saved with the project");
});
