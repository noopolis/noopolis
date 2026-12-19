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

  test("Visitor history shows recorded arrivals only, staff apart, each once as the Feed saw it; What if opens drafts in the sheet", { timeout: 240_000 }, async () => {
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

      // Gerrit leaves for work at 08:40, Wim and Hendrik come in as customers from 08:35. At 60x a 15 s tick comes every
      // 250 ms: the clock passes 09:20 in about 50 s. The Feed is drawn from the live frames, apart from the recording
      // the sheet reads, so every arrival line it shows while the run plays is noted as an independent count.
      await page.getByRole("button", { name: "Show session activity" }).click();
      const activity = page.getByRole("region", { name: "Session activity" });
      await activity.getByRole("radiogroup", { name: "Playback speed" }).getByRole("radio", { name: /^60×/ }).click();
      await page.evaluate(() => {
        const seen = new Set<string>();
        const note = (): void => {
          for (const line of document.querySelectorAll('[aria-label="Activity feed"] .live-log li')) {
            const text = line.textContent ?? "";
            if (text.endsWith(" arrived at Canal Hardware")) seen.add(text);
          }
          document.documentElement.dataset["canalArrivals"] = JSON.stringify([...seen]);
        };
        new MutationObserver(note).observe(document.body, { childList: true, subtree: true });
      });
      await page.getByRole("button", { name: "Play live simulation" }).click();
      await page.waitForFunction(() => Number(document.querySelector<HTMLElement>(".live-dock")?.dataset["liveTick"]) >= 200, undefined, { timeout: 120_000, polling: 100 });
      await page.getByRole("button", { name: "Pause live simulation" }).click();
      // The open place sheet lies over the panel's close button (noted for the session panel's owner), so press it directly.
      await page.getByRole("button", { name: "Close session panel" }).dispatchEvent("click");
      await activity.waitFor({ state: "detached" });
      const fed = (JSON.parse(await page.evaluate(() => document.documentElement.dataset["canalArrivals"] ?? "[]")) as string[])
        .map((line) => { const m = /^(\d\d:\d\d)(.+) arrived at Canal Hardware$/.exec(line); return m ? m[2] + " " + m[1] : line; }).sort();
      assert.deepEqual(fed.map((line) => line.slice(0, -6)), ["Gerrit Brouwer", "Hendrik Smit", "Wim Jansen"], "the Feed saw each arrival once");

      await sheet.locator('.v33-visits[data-v33-visits="recorded"]').waitFor();
      const staff = sheet.getByRole("region", { name: "Staff" });
      const visitors = sheet.getByRole("region", { name: "Visitors" });
      await visitors.locator(".v33-visit").nth(1).waitFor();
      const rows = async (region: typeof staff): Promise<string[]> => region.locator(".v33-visit").evaluateAll((els) =>
        els.map((el) => [el.querySelector("b")?.textContent, el.querySelector("small")?.textContent, el.querySelector("time")?.textContent].join(" | ")));
      const staffRows = await rows(staff), visitorRows = await rows(visitors);
      assert.equal(staffRows.length, 1);
      assert.match(staffRows[0] ?? "", /^Gerrit Brouwer \| Arrived for work \| 08:[45]\d$/);
      assert.deepEqual(visitorRows.map((row) => row.split(" | ").slice(0, 2).join(" | ")).sort(), ["Hendrik Smit | Came in", "Wim Jansen | Came in"]);
      // The sheet's arrivals are the Feed's, name for name and minute for minute: nothing counted twice, nothing made up.
      assert.deepEqual([...staffRows, ...visitorRows].map((row) => { const [name, , time] = row.split(" | "); return name + " " + time; }).sort(), fed);
      assert.match(await sheet.locator(".v33-visits-total").innerText(), /^2\s+entr/);
      assert.match(await sheet.locator(".v33-visits-total small").innerText(), /^Recorded 08:30 to 09:[1-5]\d$/);
      assert.equal(await sheet.locator("[data-v33-visits-gaps]").count(), 0, "a run played tick by tick has no gaps");
      assert.deepEqual(await axeViolations(page, "#inspector"), [], "recorded history AA");
      // Reading the recording again from the start lists the same arrivals, so a fresh scan adds none twice.
      await sheet.getByRole("button", { name: "Back to Canal Hardware" }).click();
      await page.locator('#inspector[data-v33-view="hub"]').waitFor();
      await sheet.locator('[data-v33-place-nav="visits"]').click();
      await sheet.locator('.v33-visits[data-v33-visits="recorded"]').waitFor();
      await visitors.locator(".v33-visit").nth(1).waitFor();
      assert.deepEqual([await rows(staff), await rows(visitors)], [staffRows, visitorRows]);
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
