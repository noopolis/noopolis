// The V33 shop sheet on Canal Hardware (Design-Board v33 hardware, shopvisits, shop): Visitor history lists only the
// arrivals the session recorded, staff apart from visitors, with an honest state before any run; What if opens the
// shop's comparison drafts in the sheet, never the timeline, and shows no result no run produced.
import assert from "node:assert/strict";
import { beforeAll, describe, test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { axeViolations, openScene } from "../world-pane/v33-browser-test-support.ts";
import { canalHardware } from "./canal-hardware-test-support.ts";

async function openShop(page: Page): Promise<void> {
  await page.locator('[data-v33-tool="find"]').click();
  const find = page.locator(".v33-tool-dock-find");
  await find.getByRole("searchbox").fill("Canal Hardware");
  await find.locator(".v33-dock-row:not([data-action='follow-agent'])", { hasText: "Canal Hardware" }).first().click();
  await page.locator('#inspector[data-v33-sheet="place"][data-v33-view="hub"]').waitFor({ state: "visible" });
}

describe.skipIf(!driver)("V33 shop Visitor history and What if", () => {
  let browser: Browser;
  let site: StaticSite;
  const shop = canalHardware();

  beforeAll(async () => {
    browser = await launchChrome();
    site = await serveDist();
    return async () => { await browser.close(); await site.close(); };
  });

  test("Visitor history shows recorded arrivals only, staff apart; What if opens drafts in the sheet", { timeout: 240_000 }, async () => {
    const { page, errors } = await openScene(browser, site.origin, shop);
    try {
      await openShop(page);
      const sheet = page.locator("#inspector");
      assert.equal((await sheet.locator("h2").innerText()).trim(), "Canal Hardware");
      assert.equal((await sheet.locator(".v33-place-photo b").innerText()).trim(), "Open · 09:00 to 18:00");
      assert.deepEqual(await sheet.locator("[data-v33-place-nav]").evaluateAll((rows) => rows.map((row) => row.getAttribute("data-v33-place-nav"))),
        ["settings", "visits", "what-if"]);
      assert.deepEqual(await sheet.locator("[data-v33-place-nav] b").allInnerTexts(), ["Shop settings", "Visitor history", "What if"]);

      // Before the clock runs nothing is recorded, and the sheet says so instead of showing a count.
      await sheet.locator('[data-v33-place-nav="visits"]').click();
      await sheet.locator('.v33-visits[data-v33-visits="none"]').waitFor();
      assert.match(await sheet.locator(".v33-visits").innerText(), /No run recorded yet/);
      assert.equal(await sheet.locator(".v33-visit").count(), 0);
      assert.deepEqual(await axeViolations(page, "#inspector"), [], "empty history AA");

      // Gerrit leaves for work at 08:40; the recording holds his arrival at the shop, listed as staff.
      // At 60x a 15 s tick comes every 250 ms: the clock passes 09:20 in about 50 s.
      await page.getByRole("button", { name: "Show session activity" }).click();
      await page.getByRole("region", { name: "Session activity" }).getByRole("radiogroup", { name: "Playback speed" }).getByRole("radio", { name: /^60×/ }).click();
      await page.getByRole("button", { name: "Close session panel" }).click();
      await page.getByRole("button", { name: "Play live simulation" }).click();
      await page.waitForFunction(() => Number(document.querySelector<HTMLElement>(".live-dock")?.dataset["liveTick"]) >= 200, undefined, { timeout: 120_000, polling: 100 });
      await page.getByRole("button", { name: "Pause live simulation" }).click();
      await sheet.locator('.v33-visits[data-v33-visits="recorded"]').waitFor();
      const staff = sheet.getByRole("region", { name: "Staff" });
      await staff.locator(".v33-visit", { hasText: "Gerrit Brouwer" }).waitFor();
      assert.match(await staff.locator(".v33-visit", { hasText: "Gerrit Brouwer" }).innerText(), /Arrived for work\s+08:[45]\d/);
      const visitors = sheet.getByRole("region", { name: "Visitors" });
      const guests = await visitors.locator(".v33-visit b").allInnerTexts();
      assert.ok(!guests.includes("Gerrit Brouwer"), "staff never count as visitors");
      assert.match(await sheet.locator(".v33-visits-total").innerText(), new RegExp("^" + guests.length + "\\s+entr"));
      assert.match(await sheet.locator(".v33-visits-total small").innerText(), /^Recorded 08:30 to 09:[1-5]\d$/);
      assert.equal(await sheet.locator("[data-v33-visits-gaps]").count(), 0, "a run played tick by tick has no gaps");
      assert.deepEqual(await axeViolations(page, "#inspector"), [], "recorded history AA");
      // A row opens the person.
      await staff.locator(".v33-visit", { hasText: "Gerrit Brouwer" }).click();
      await page.locator('#inspector[data-v33-sheet="person"][data-entity="gerrit-brouwer"]').waitFor();

      // What if opens the shop's comparison drafts in the sheet; the timeline stays shut and no result shows.
      await openShop(page);
      await sheet.locator('[data-v33-place-nav="what-if"]').click();
      await page.locator('#inspector[data-v33-view="whatif"]').waitFor();
      assert.equal(await page.getByRole("region", { name: "Expanded timeline" }).count(), 0, "What if is no timeline detour");
      assert.deepEqual(await sheet.locator("[data-v33-whatif] b").allInnerTexts(), ["Window lighting", "Stops outside", "Window display"]);
      await sheet.locator('[data-v33-whatif="display"]').click();
      await sheet.locator('[data-v33-whatif="display"][aria-pressed="true"]').waitFor();
      const draft = sheet.locator('[data-v33-whatif-draft="display"]');
      assert.deepEqual(await draft.locator("figcaption").evaluateAll((els) => els.map((el) => el.textContent)), ["AUsual display", "BNew display"]);
      assert.match(await draft.getByRole("status").innerText(), /needs branched runs, which are not available yet\. No results are shown\./);
      assert.doesNotMatch(await draft.innerText(), /\d+\s+entries/, "no made-up counts");
      assert.deepEqual(await axeViolations(page, "#inspector"), [], "What if AA");
      await draft.locator('[data-v33-place-nav="visits"]').click();
      await page.locator('#inspector[data-v33-view="visits"]').waitFor();
      await sheet.getByRole("button", { name: "Back to Canal Hardware" }).click();
      await page.locator('#inspector[data-v33-view="hub"]').waitFor();
      assert.deepEqual(errors, [], "zero console and page errors");
    } finally {
      await page.close();
    }
  });
});
