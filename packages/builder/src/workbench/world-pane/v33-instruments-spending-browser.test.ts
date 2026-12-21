// Spending reads the world's settled payments only. A shop owner plays the café with Banking, sees a real sale on the
// card, and a confirmed reset starts a fresh run: no total, no sale, no carried figure.
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { beforeAll, describe, test } from "vitest";
import type { Browser } from "playwright-core";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { openScene } from "./v33-browser-test-support.ts";

const shotDir = process.env["NOOPOLIS_INSTRUMENT_SHOTS"];

describe.skipIf(!driver)("V33 spending instrument", () => {
  let browser: Browser;
  let site: StaticSite;
  beforeAll(async () => {
    browser = await launchChrome();
    site = await serveDist();
    return async () => { await browser.close(); await site.close(); };
  });

  test("a café sale shows on the card, and a confirmed reset clears it like a fresh run", { timeout: 400_000 }, async () => {
    const base = validateSociety(registryDocument("society/scene-brewed-awakening"));
    // Every person runs on rules (no model), which still starts the world's mind worker that settles card and cash sales.
    const cafe = { ...base };
    delete cafe.population;
    const society = validateSociety({ ...cafe, people: base.people.map((person) => ({ ...person, mind: { body: "mechanical", rules: "deterministic", voice: false } })), liveSession: { ...base.liveSession, banking: { balance: 100, creditLimit: 200 } } });
    const { page, errors } = await openScene(browser, site.origin, society, 1440, 900);
    try {
      await page.getByRole("button", { name: "Show session activity" }).click();
      await page.getByRole("region", { name: "Session activity" }).getByRole("radiogroup", { name: "Playback speed" }).getByRole("radio", { name: /^60×/ }).last().click();
      await page.getByRole("button", { name: "Close session panel" }).click();
      const dock = page.locator(".v33-tool-dock-measure");
      await page.locator('[data-v33-tool="measure"]').click();
      await dock.waitFor({ state: "visible" });
      await dock.locator('[data-measure="add"]').click();
      await dock.locator('[data-instrument="spending"][data-scope="city"]').first().click();
      await dock.locator('[data-measure="install"], [data-measure="save"]').click();
      const text = async (expected?: RegExp): Promise<string> => {
        if (!(await dock.isVisible())) await page.locator('[data-v33-tool="measure"]').click();
        if (expected) await card.filter({ hasText: expected }).waitFor();
        return card.innerText();
      };
      const card = dock.locator('.v33-meas-card[data-instrument="spending"]').first();
      await card.waitFor();
      assert.match(await card.innerText(), /Play a run to see sales|no sale settled yet/, "before any run: no figure");
      await page.getByRole("button", { name: "Play live simulation" }).click();
      if (!(await dock.isVisible())) await page.locator('[data-v33-tool="measure"]').click();
      await dock.waitFor({ state: "visible" });
      await page.waitForFunction(() => /[1-9]\d* sales?/.test(document.querySelector<HTMLElement>('.v33-tool-dock-measure .v33-meas-card[data-instrument="spending"]')?.innerText ?? ""), undefined, { timeout: 300_000, polling: 500 })
        .catch(async (error: unknown) => {
          if (shotDir) { await page.screenshot({ path: `${shotDir}/spending-timeout.png` }); await writeFile(`${shotDir}/spending-timeout.txt`, await page.locator(".live-dock").getAttribute("data-live-tick") ?? ""); }
          throw error;
        });
      await page.getByRole("button", { name: "Pause live simulation" }).click();
      const sold = await text();
      if (shotDir) { await page.screenshot({ path: `${shotDir}/spending-sale.png` }); await writeFile(`${shotDir}/spending-sale.txt`, sold); }
      assert.doesNotMatch(sold, /Banking is not installed/);
      const count = Number(/(\d+) sales?/.exec(sold)![1]);
      assert.ok(count >= 1, `a settled sale is counted: ${sold}`);
      // Cancel keeps the figure; a confirmed reset is a fresh run.
      const panel = page.getByRole("region", { name: "Session activity" });
      await page.getByRole("button", { name: "Show session activity" }).click();
      await panel.getByRole("button", { name: "Reset session", exact: true }).click();
      await page.getByRole("dialog", { name: "Reset session?" }).getByRole("button", { name: "Cancel" }).click();
      await page.getByRole("button", { name: "Close session panel" }).click();
      await panel.waitFor({ state: "hidden" });
      assert.match(await text(), new RegExp(`\\b${count} sales?`), "cancel keeps the sales");
      await page.getByRole("button", { name: "Show session activity" }).click();
      await panel.getByRole("button", { name: "Reset session", exact: true }).click();
      await page.getByRole("dialog", { name: "Reset session?" }).getByRole("button", { name: "Reset session" }).click();
      await page.getByRole("button", { name: "Close session panel" }).click();
      await page.waitForFunction(() => document.querySelector<HTMLElement>(".live-dock")?.dataset["liveTick"] === "0");
      const empty = /no sale settled yet|Play a run to see sales/;
      const after = await text(empty);
      if (shotDir) await writeFile(`${shotDir}/spending-reset.txt`, after);
      assert.match(after, empty, `a fresh run has no sale: ${after}`);
      assert.deepEqual(errors, []);
    } catch (error) {
      if (shotDir) await page.screenshot({ path: `${shotDir}/spending-failure.png` });
      throw error;
    } finally {
      await page.close();
    }
  });
});
