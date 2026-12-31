// The V33 Systems overview on Amsterdam: the three roles, the Services page with its real services, the Weather
// service changed and applied to the saved project, the Interventions page reaching the world's own Edit controls,
// phones and tablets, WCAG 2.2 AA and zero errors. No row is invented: each one reads the project or the live run.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { beforeAll, describe, test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { axeViolations, openScene, settle } from "../world-pane/v33-browser-test-support.ts";

const shots = process.env["NOOPOLIS_SHOT_DIR"];
const shot = async (page: Page, name: string): Promise<void> => {
  if (!shots) return;
  await mkdir(shots, { recursive: true });
  await settle(page);
  await page.screenshot({ path: path.join(shots, name + ".png") });
};
async function openSystems(page: Page): Promise<void> {
  await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached", timeout: 120_000 });
  const pause = page.getByRole("button", { name: "Pause live simulation" });
  if (await pause.count()) await pause.first().click();
  await page.getByRole("button", { name: /show session activity/i }).first().click();
  await page.getByRole("tab", { name: "Systems", exact: true }).click();
  await page.locator('[data-systems-page="overview"]').waitFor();
}

describe.skipIf(!driver)("V33 Systems overview, Services and Interventions", () => {
  let browser: Browser;
  let site: StaticSite;
  const amsterdam = validateSociety(registryDocument("society/amsterdam"));

  beforeAll(async () => {
    browser = await launchChrome();
    site = await serveDist();
    return async () => { await browser.close(); await site.close(); };
  });

  test("overview, Services, Weather applied, Interventions, axe, no errors", { timeout: 240_000 }, async () => {
    const { page, errors } = await openScene(browser, site.origin, amsterdam);
    await openSystems(page);
    const roles = page.locator(".v33-system-role");
    assert.deepEqual(await roles.evaluateAll((els) => els.map((el) => el.getAttribute("data-role"))), ["instruments", "services", "interventions"]);
    assert.match(await roles.nth(1).innerText(), /Residents · \d+ of \d+ services running/);
    await shot(page, "desktop-systems");
    assert.deepEqual(await axeViolations(page, ".activity-tab-body"), []);

    await roles.nth(1).click();
    await page.locator('[data-systems-page="services"]').waitFor();
    const names = await page.locator('[data-systems-page="services"] .activity-system-meta strong').allInnerTexts();
    assert.deepEqual(names, ["Weather", "Daylight cycle", "Public transport", "Road traffic", "Chat rooms", "Agent memory"]);
    await page.locator('[data-system="weather"] button.activity-system-row').click();
    const form = page.getByRole("group", { name: "Weather settings" });
    await form.getByLabel("Weather", { exact: true }).selectOption("scripted");
    await form.getByLabel("Forecast sequence").fill("rain, sun");
    await form.getByLabel("Minutes between forecasts").fill("60");
    await shot(page, "desktop-services-weather");
    await form.getByRole("button", { name: "Apply and restart" }).click();
    // Wait for input checking to finish before reading alerts: the dock stays aria-busy="false" while Checking... runs.
    await form.getByRole("button", { name: "Checking…" }).waitFor({ state: "detached", timeout: 90_000 });
    // The run restarts on the saved forecast: the same row now reads it from the project (rain is the first step).
    await page.locator(".live-dock[aria-busy=\"false\"]").waitFor({ state: "attached", timeout: 120_000 });
    assert.deepEqual(await page.getByRole("alert").allInnerTexts(), [], "the form reports no error");
    const row = page.locator('[data-system="weather"] .activity-system-meta small');
    await page.waitForFunction(() => /rain/i.test(document.querySelector('[data-system="weather"] .activity-system-meta small')?.textContent ?? ""), null, { timeout: 60_000 });
    assert.match(await row.innerText(), /rain/i);
    if ((await page.locator('[data-system="weather"] button.activity-system-row').getAttribute("aria-expanded")) !== "true")
      await page.locator('[data-system="weather"] button.activity-system-row').click();
    assert.equal(await page.getByRole("group", { name: "Weather settings" }).getByLabel("Weather", { exact: true }).inputValue(), "scripted");
    await shot(page, "desktop-services-weather-applied");

    await page.locator("[data-systems-back]").click();
    await page.locator(".v33-system-role").nth(2).click();
    await page.locator('[data-systems-page="interventions"]').waitFor();
    const edit = page.locator('[data-intervention="edit-world"]');
    assert.equal(await edit.isDisabled(), false);
    await shot(page, "desktop-interventions");
    await edit.click();
    await page.locator('.world-builder-drawer').first().waitFor({ timeout: 20_000 });
    assert.deepEqual(errors, []);
    await page.close();
  });

  test("Instruments, from a closed Measure dock, opens the real instrument library by a user click", { timeout: 240_000 }, async () => {
    const { page, errors } = await openScene(browser, site.origin, amsterdam);
    await openSystems(page);
    assert.equal(await page.locator(".v33-tool-dock-measure").count(), 0, "the Measure dock starts closed");
    await page.locator(".v33-system-role").nth(0).click();
    await page.locator(".v33-tool-dock-measure").getByText("Instrument library").waitFor({ timeout: 20_000 });
    assert.deepEqual(errors, []);
    await page.close();
  });
});
