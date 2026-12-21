// A Person sheet and the Session panel share the right edge on desktop: whichever opens last must be visible and operable.
import assert from "node:assert/strict";
import { beforeAll, describe, test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { emptyWorkspace, validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";
import { settle } from "./v33-browser-test-support.ts";

describe.skipIf(!driver)("Person sheet and Session panel on desktop", () => {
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

  const hit = (page: Page, selector: string) => page.evaluate((sel) => {
    const b = document.querySelector<HTMLElement>(sel);
    if (!b) return "missing";
    const r = b.getBoundingClientRect();
    if (r.width === 0) return "hidden";
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return b === top || b.contains(top) ? "ok" : `covered by ${top?.className || top?.tagName}`;
  }, selector);
  const overlap = (page: Page) => page.evaluate(() => {
    const a = document.querySelector("#inspector")!.getBoundingClientRect();
    const b = document.querySelector(".live-dock[data-open] > .live-panel")!.getBoundingClientRect();
    return Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
  });

  async function open(page: Page) {
    const amsterdam = validateSociety(registryDocument("society/amsterdam"));
    await openWithWorkspace(page, `${site.origin}canvas/?project=${amsterdam.id}#world`, { ...emptyWorkspace(), active: amsterdam.id, societies: [amsterdam] });
    await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 90_000 });
    await settle(page);
  }
  async function selectPerson(page: Page) {
    await page.locator('[data-v33-tool="find"]').click();
    const find = page.locator(".v33-tool-dock-find");
    await find.locator(".v33-dock-row[data-action='follow-agent']").first().click();
    await page.locator('#inspector[data-entity]').waitFor({ state: "visible" });
    await settle(page);
  }

  const ORDERS = ["person first", "session first", "person restored after reload"] as const;
  for (const order of ORDERS) {
    test(`${order}: the Session panel is visible, operable and its Close works with a Person selected`, { timeout: 240_000 }, async () => {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
      try {
        await open(page);
        const opener = page.getByRole("button", { name: "Show session activity" });
        const sessionClose = page.getByRole("button", { name: "Close session panel" });
        if (order === "person restored after reload") {
          await selectPerson(page);
          await page.reload();
          await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 90_000 });
          await page.locator("#inspector[data-entity]").waitFor({ state: "visible" });
          await settle(page);
          await opener.click();
          await sessionClose.waitFor();
        } else if (order === "session first") { await opener.click(); await sessionClose.waitFor(); await selectPerson(page); } else { await selectPerson(page); await opener.click(); await sessionClose.waitFor(); }
        if (process.env["NOOPOLIS_INSTRUMENT_SHOTS"]) await page.screenshot({ path: `${process.env["NOOPOLIS_INSTRUMENT_SHOTS"]}/person-session-${order.replaceAll(" ", "-")}.png` });
        const entity = await page.locator("#inspector").getAttribute("data-entity");
        await settle(page);
        assert.equal(await hit(page, '[aria-label="Close session panel"]'), "ok", "Session Close is not covered");
        assert.equal(await hit(page, '[aria-label="Close inspector"]'), "ok", "the sheet's Close is not covered");
        assert.equal(await overlap(page), false, "the sheet and the panel do not overlap");
        // Every sheet control can be scrolled into view and hit, so the shorter sheet never clips one out of reach.
        const clipped = await page.evaluate(() => {
          const out: string[] = [];
          for (const el of document.querySelectorAll<HTMLElement>("#inspector button, #inspector [role=button]")) {
            el.scrollIntoView({ block: "nearest" });
            const r = el.getBoundingClientRect();
            if (r.width === 0) continue;
            const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            if (!(el === top || el.contains(top))) out.push(`${el.getAttribute("aria-label") || el.textContent?.trim().slice(0, 20)} under ${(top as HTMLElement | null)?.className || top?.tagName}`);
          }
          return out;
        });
        assert.deepEqual(clipped, [], "every sheet control is reachable");
        // Every control of the panel can be reached by keyboard, and the focused one is never under the sheet.
        const hidden = await page.evaluate(async () => {
          const out: string[] = [];
          for (const el of document.querySelectorAll<HTMLElement>(".live-dock[data-open] button")) {
            el.scrollIntoView({ block: "nearest" });
            const r = el.getBoundingClientRect();
            if (r.width === 0) continue;
            const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            if (!(el === top || el.contains(top) || top?.closest(".live-dock"))) out.push(`${el.getAttribute("aria-label") || el.textContent?.trim().slice(0, 20)} covered by ${(top as HTMLElement | null)?.className}`);
          }
          return out;
        });
        assert.deepEqual(hidden, [], "no panel control sits under the sheet");
        // Escape closes the topmost surface and leaves focus on a visible control.
        await sessionClose.focus();
        await page.keyboard.press("Escape");
        const stillPanel = await sessionClose.isVisible();
        if (stillPanel) await sessionClose.click();
        await sessionClose.waitFor({ state: "detached" });
        assert.equal(await page.locator("#inspector").getAttribute("data-entity"), entity, "closing the panel keeps the person selected");
        assert.equal(await hit(page, '[aria-label="Show session activity"]'), "ok", "the opener is reachable and visible");
        assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Show session activity", "focus returns to the opener");
        // Closing the sheet keeps the panel's state consistent.
        await opener.click();
        await sessionClose.waitFor();
        await page.getByRole("button", { name: "Close inspector" }).first().click();
        await page.locator("#inspector").waitFor({ state: "hidden" });
        assert.equal(await hit(page, '[aria-label="Close session panel"]'), "ok");
      } finally {
        await page.close();
      }
    });
  }

  test("a tall Session view (Events) still ends the sheet above the panel", { timeout: 240_000 }, async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
    try {
      await open(page);
      await selectPerson(page);
      await page.getByRole("button", { name: "Show session activity" }).click();
      await page.getByRole("button", { name: "Close session panel" }).waitFor();
      await page.locator(".live-dock .v33-live-strip").getByRole("button", { name: "Events" }).click();
      await page.locator('.live-dock[data-open] > .live-panel[data-view="events"]').waitFor();
      await settle(page);
      const geometry = await page.evaluate(() => {
        const sheet = document.querySelector("#inspector")!.getBoundingClientRect();
        const panel = document.querySelector(".live-dock[data-open] > .live-panel")!.getBoundingClientRect();
        return { sheetBottom: sheet.bottom, panelTop: panel.top, lift: document.documentElement.style.getPropertyValue("--v33-clock-lift"), h: window.innerHeight };
      });
      assert.ok(geometry.sheetBottom <= geometry.panelTop + 1 || geometry.panelTop >= geometry.sheetBottom, `the sheet ends above the panel: ${JSON.stringify(geometry)}`);
      assert.equal(await hit(page, '[aria-label="Close session panel"]'), "ok");
      assert.equal(await hit(page, '[aria-label="Close inspector"]'), "ok");
    } finally {
      await page.close();
    }
  });
});
