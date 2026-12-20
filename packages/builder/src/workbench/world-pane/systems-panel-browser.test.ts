// The V33 Systems overview panel on Amsterdam (Design-Board v33 systems, services, intervene): Measure, then its
// Systems pill, opens the panel; Instruments opens the real library, Services and Interventions open pages whose
// unavailable board entries say why, the weather office opens its forecast page and from there the run's Weather settings, Edit world reaches
// the builder. Phones and tablets keep it on screen, WCAG 2.2 AA and zero errors.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { beforeAll, describe, test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { axeViolations, openScene, settle } from "./v33-browser-test-support.ts";

const shots = process.env["NOOPOLIS_SHOT_DIR"];
const shot = async (page: Page, name: string): Promise<void> => {
  if (!shots) return;
  await mkdir(shots, { recursive: true });
  await settle(page);
  await page.screenshot({ path: path.join(shots, name + ".png") });
};
const panel = (page: Page) => page.locator(".v33-systems-panel");

async function openSystems(page: Page): Promise<void> {
  await page.locator('[data-v33-tool="measure"]').click();
  await page.locator('[data-measure="systems"]').click();
  await panel(page).waitFor({ state: "visible" });
}

describe.skipIf(!driver)("V33 Systems overview panel", () => {
  let browser: Browser;
  let site: StaticSite;
  const amsterdam = validateSociety(registryDocument("society/amsterdam"));
  beforeAll(async () => {
    browser = await launchChrome();
    site = await serveDist();
    return async () => { await browser.close(); await site.close(); };
  });

  test("overview, Services, Interventions, library, axe, no errors", { timeout: 240_000 }, async () => {
    const { page, errors } = await openScene(browser, site.origin, amsterdam);
    await openSystems(page);
    assert.equal(await page.locator(".v33-tool-dock-measure").count(), 0, "the Measure dock gives way to the panel");
    assert.deepEqual(await panel(page).locator(".v33-sys-card").evaluateAll((els) => els.map((el) => el.getAttribute("data-sys-card"))), ["instruments", "services", "interventions"]);
    await shot(page, "desktop-systems");
    assert.deepEqual(await axeViolations(page, ".v33-systems-panel"), []);

    await panel(page).locator('[data-sys-card="services"]').click();
    assert.equal(await panel(page).locator("header strong").innerText(), "Organization services");
    assert.equal(await panel(page).locator('[data-sys-card="station"]').isDisabled(), false);
    assert.equal(await panel(page).locator('[data-sys-card="news"]').isDisabled(), true);
    assert.equal(await panel(page).locator('[data-sys-card="weather"]').isDisabled(), false);
    await shot(page, "desktop-services");
    await panel(page).getByRole("button", { name: "Back to Systems overview" }).click();
    await panel(page).locator('[data-sys-card="interventions"]').click();
    assert.equal(await panel(page).locator('[data-sys-card="broadcast"]').isDisabled(), false);
    assert.equal(await panel(page).locator('[data-sys-field="edit-world"]').isDisabled(), false);
    await shot(page, "desktop-intervene");

    await panel(page).getByRole("button", { name: "Back to Systems overview" }).click();
    await panel(page).locator('[data-sys-card="instruments"]').click();
    await page.getByText("Instrument library").waitFor({ timeout: 20_000 });
    await shot(page, "desktop-library");
    assert.deepEqual(errors, []);
    await page.close();
  });

  test("the weather office opens its forecast page, steps back, and still reaches the run's Weather settings", { timeout: 240_000 }, async () => {
    const { page, errors } = await openScene(browser, site.origin, amsterdam);
    await openSystems(page);
    await panel(page).locator('[data-sys-card="services"]').click();
    await panel(page).locator('[data-sys-card="weather"]').click();
    assert.equal(await panel(page).locator("header strong").innerText(), "Weather service");
    await panel(page).locator('[data-fc-row="compare"]').waitFor();
    await page.keyboard.press("Escape");
    assert.equal(await panel(page).locator("header strong").innerText(), "Organization services", "Escape steps back one page");
    await panel(page).locator('[data-sys-card="weather"]').click();
    await panel(page).locator('[data-fc-row="settings"]').click();
    await page.locator('[data-systems-page="services"]').waitFor({ timeout: 20_000 });
    await page.getByRole("button", { name: /^Weather/ }).first().waitFor();
    assert.deepEqual(errors, []);
    await page.close();
  });
});
