// A Place sheet must not cover the Session panel's Close button, and each must close from either state with focus returning.
import assert from "node:assert/strict";
import { beforeAll, describe, test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { emptyWorkspace, validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";
import { settle } from "./v33-browser-test-support.ts";

const LAYOUTS = [{ name: "desktop", width: 1440, height: 900, touch: false }, { name: "mobile", width: 390, height: 844, touch: true }] as const;
const shotDir = process.env["NOOPOLIS_INSTRUMENT_SHOTS"];

describe.skipIf(!driver)("Session panel Close and the Place sheet", () => {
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

  const hit = (page: Page, label: string) => page.evaluate((name) => {
    const b = document.querySelector<HTMLElement>(`[aria-label="${name}"]`);
    if (!b) return "missing";
    const r = b.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return b === top || b.contains(top) ? "ok" : `covered by ${top?.className || top?.tagName}`;
  }, label);

  for (const layout of LAYOUTS) {
    test(`${layout.name}: Close stays reachable with a Place sheet open and both close with focus kept`, { timeout: 240_000 }, async () => {
      const amsterdam = validateSociety(registryDocument("society/amsterdam"));
      const page = await browser.newPage({ viewport: { width: layout.width, height: layout.height }, hasTouch: layout.touch, isMobile: layout.touch, reducedMotion: "reduce" });
      try {
        await openWithWorkspace(page, `${site.origin}canvas/?project=${amsterdam.id}#world`, { ...emptyWorkspace(), active: amsterdam.id, societies: [amsterdam] });
        await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 90_000 });
        await settle(page);
        await page.getByRole("button", { name: "Show session activity" }).click();
        await page.getByRole("button", { name: "Close session panel" }).waitFor();
        assert.equal(await hit(page, "Close session panel"), "ok", "Close is reachable before a sheet opens");
        // Open a Place sheet through Find while the Session panel is open.
        if (shotDir) await page.screenshot({ path: `${shotDir}/session-${layout.name}.png` });
        await page.locator('[data-v33-tool="find"]').click();
        const find = page.locator(".v33-tool-dock-find");
        await find.getByRole("searchbox").fill("Kalverstraat");
        await find.locator(".v33-dock-row:not([data-action='follow-agent'])", { hasText: "Kalverstraat" }).first().click();
        await page.locator('#inspector[data-v33-sheet="place"]').waitFor({ state: "visible" });
        await settle(page);
        if (shotDir) await page.screenshot({ path: `${shotDir}/sheetclose-${layout.name}.png` });
        assert.equal(await hit(page, "Close session panel"), "ok", "the Session panel's Close is not covered by the Place sheet");
        assert.equal(await hit(page, "Close inspector"), "ok", "the sheet's Close is not covered by the Session panel");
        // Nothing of the sheet sits under the panel: it ends above it, and every sheet control can be brought into view uncovered.
        const geometry = await page.evaluate(() => {
          const sheet = document.querySelector("#inspector")!.getBoundingClientRect();
          const panel = document.querySelector(".live-dock[data-open]")!.getBoundingClientRect();
          return { sheetBottom: sheet.bottom, panelTop: panel.top };
        });
        if (layout.touch) assert.ok(geometry.sheetBottom <= geometry.panelTop + 1, `the sheet ends above the panel: ${JSON.stringify(geometry)}`);
        const covered = await page.evaluate(async () => {
          const out: string[] = [];
          for (const el of document.querySelectorAll<HTMLElement>("#inspector button, #inspector [role=button], #inspector a[href]")) {
            el.scrollIntoView({ block: "nearest" });
            const r = el.getBoundingClientRect();
            if (r.width === 0) continue;
            const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            if (!(el === top || el.contains(top))) out.push(`${el.textContent?.trim().slice(0, 24) || el.getAttribute("aria-label")} covered by ${(top as HTMLElement | null)?.className}`);
          }
          return out;
        });
        assert.deepEqual(covered, [], "every sheet control is reachable, none under the panel");
        // Opaque surfaces on the phone, where the panel stacks over the sheet; desktop keeps its glass.
        for (const scheme of (layout.touch ? ["dark", "light"] : []) as ("dark" | "light")[]) {
          await page.evaluate((t) => { document.documentElement.dataset["theme"] = t; }, scheme);
          await settle(page);
          const alphas = await page.evaluate(() => [".live-dock[data-open] > .live-panel", ".live-dock[data-open] > .live-strip"].map((sel) => {
            const bg = getComputedStyle(document.querySelector(sel)!).backgroundImage + " " + getComputedStyle(document.querySelector(sel)!).backgroundColor;
            return /rgba\([^)]*0\.\d+\)|rgb\([^)]*\/ 0?\.\d+/.test(bg) ? bg : "opaque";
          }));
          assert.deepEqual(alphas, ["opaque", "opaque"], `${scheme} panel and bar are opaque`);
          if (shotDir) await page.screenshot({ path: `${shotDir}/sheetclose-${layout.name}-${scheme}.png` });
        }
        await page.evaluate(() => { delete document.documentElement.dataset["theme"]; });
        const sessionClose = page.getByRole("button", { name: "Close session panel" });
        const sheetClose = page.getByRole("button", { name: "Close inspector" });
        const opener = page.getByRole("button", { name: "Show session activity" });

        // State A: close the Session panel first. The sheet stays and focus returns to the control that opened the panel.
        await sessionClose.click();
        await sessionClose.waitFor({ state: "detached" });
        assert.equal(await page.locator('#inspector[data-v33-sheet="place"]').isVisible(), true);
        assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Show session activity", "focus returns to the panel's opener");
        await sheetClose.click();
        await page.locator("#inspector").waitFor({ state: "hidden" });

        // State B: reopen the panel and a sheet, close the sheet first; the panel stays reachable and closes.
        await opener.click();
        await sessionClose.waitFor();
        await page.locator('[data-v33-tool="find"]').click();
        await find.getByRole("searchbox").fill("Kalverstraat");
        await find.locator(".v33-dock-row:not([data-action='follow-agent'])", { hasText: "Kalverstraat" }).first().click();
        await page.locator('#inspector[data-v33-sheet="place"]').waitFor({ state: "visible" });
        assert.equal(await hit(page, "Close session panel"), "ok");
        await sheetClose.click();
        await page.locator("#inspector").waitFor({ state: "hidden" });
        assert.equal(await sessionClose.isVisible(), true, "the panel is still open");
        await sessionClose.click();
        await sessionClose.waitFor({ state: "detached" });
        assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Show session activity");
      } finally {
        await page.close();
      }
    });
  }
});
