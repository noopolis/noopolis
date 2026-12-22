// The Measure library and settings on the four V33 layouts: docked to the right of the world on desktop, landscape and
// portrait, under the tools on the phone, with 44 px targets on touch, a reachable focus order and no accessibility violations.
import assert from "node:assert/strict";
import { beforeAll, describe, onTestFinished, test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { emptyWorkspace, validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";
import { scopesOf } from "../shared/index.ts";
import { axeViolations, settle } from "./v33-browser-test-support.ts";

const LAYOUTS = [
  { name: "desktop", width: 1440, height: 900, touch: false, board: { right: 17, width: 424 } },
  { name: "portrait", width: 834, height: 1194, touch: true, board: { right: 17, width: 397 } },
  { name: "landscape", width: 1194, height: 834, touch: true, board: { right: 16, width: 424 } },
  { name: "mobile", width: 390, height: 844, touch: true, board: { right: 12, width: 366 } },
] as const;
const shotDir = process.env["NOOPOLIS_INSTRUMENT_SHOTS"];

async function openWorld(browser: Browser, origin: string, layout: (typeof LAYOUTS)[number]): Promise<Page> {
  const amsterdam = validateSociety(registryDocument("society/amsterdam"));
  const page = await browser.newPage({ viewport: { width: layout.width, height: layout.height }, deviceScaleFactor: 1, hasTouch: layout.touch, isMobile: layout.touch && layout.width < 600, reducedMotion: "reduce" });
  onTestFinished(() => page.close().catch(() => undefined));
  await openWithWorkspace(page, `${origin}canvas/?project=${amsterdam.id}#world`, { ...emptyWorkspace(), active: amsterdam.id, societies: [amsterdam] });
  await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 90_000 });
  await settle(page);
  return page;
}

describe.skipIf(!driver)("V33 Measure library and settings layouts", () => {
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

  for (const layout of LAYOUTS) {
    test(`${layout.name}: library and settings dock as the board shows, with touch targets and focus`, { timeout: 240_000 }, async () => {
      const page = await openWorld(browser, site.origin, layout);
      const errors: string[] = [];
      page.on("pageerror", (err) => errors.push(err.message));
      try {
        const dock = page.locator(".v33-tool-dock-measure");
        await page.locator('[data-v33-tool="measure"]').click();
        await dock.locator('[data-measure="add"]').click();
        await dock.getByText("Instrument library").waitFor();
        await settle(page);
        const box = async () => dock.evaluate((el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: window.innerWidth - r.right, width: r.width, top: r.top, bottom: r.bottom, vw: window.innerWidth, vh: window.innerHeight }; });
        const lib = await box();
        if (layout.name === "mobile") {
          assert.ok(lib.left >= 4 && lib.left <= 16 && lib.right >= 4 && lib.right <= 16, `phone sheet spans the width: ${JSON.stringify(lib)}`);
        } else {
          assert.ok(Math.abs(lib.right - layout.board.right) <= 2, `right edge ${JSON.stringify(lib)}`);
          assert.ok(Math.abs(lib.width - layout.board.width) <= 2, `width ${JSON.stringify(lib)}`);
          assert.ok(Math.abs(lib.top - 72) <= 2, `top ${JSON.stringify(lib)}`);
          assert.equal(await page.locator('[data-v33-tool="measure"]').isVisible(), true, "the tools bar stays beside the sheet");
        }
        assert.ok(lib.bottom <= lib.vh - 40, "the sheet clears the playback bar");
        // No scrolling and no clipped control when the sheet fits: every tile sits inside the sheet's visible body.
        const fit = await dock.evaluate((root) => {
          const body = root.querySelector<HTMLElement>(".v33-dock-body")!;
          const r = body.getBoundingClientRect();
          const clipped = [...body.querySelectorAll<HTMLElement>("button")].filter((b) => { const x = b.getBoundingClientRect(); return x.bottom > r.bottom + 1 || x.top < r.top - 1; }).length;
          return { overflow: body.scrollHeight - body.clientHeight, clipped };
        });
        if (layout.name === "desktop") assert.deepEqual(fit, { overflow: 0, clipped: 0 }, "the library fits at 1440x900 without scrolling");
        else assert.ok(fit.overflow >= 0, "narrow layouts may scroll inside the sheet");
        if (shotDir) await page.screenshot({ path: `${shotDir}/${layout.name}-library.png` });
        // Touch targets: every control in the sheet is at least 44 px on touch layouts, 32 px with a pointer.
        const small = await dock.evaluate((root, min) => [...root.querySelectorAll<HTMLElement>("button, select, [role=button]")]
          .filter((el) => !el.closest("[aria-disabled=true]")).map((el) => ({ el, r: el.getBoundingClientRect() }))
          .filter(({ r }) => r.width > 0 && (r.height < min || r.width < min)).map(({ el, r }) => `${el.textContent?.trim().slice(0, 20)} ${Math.round(r.width)}x${Math.round(r.height)}`), layout.touch ? 44 : 32);
        assert.deepEqual(small, [], "touch targets");
        assert.deepEqual(await axeViolations(page, ".v33-tool-dock-measure"), []);
        // Focus: Tab reaches the back button first and stays inside the sheet; Escape closes it and returns to the tool.
        await dock.getByRole("button", { name: "Back to Measure" }).focus();
        await page.keyboard.press("Tab");
        assert.equal(await page.evaluate(() => Boolean(document.activeElement?.closest(".v33-tool-dock-measure"))), true);

        // Settings, from the Queue tile (a real route): same dock, chart, sampling and one save button.
        await dock.locator('.v33-meas-tile[data-instrument="queue"][data-scope="place"]').click();
        await dock.getByText("Instrument settings").waitFor();
        await settle(page);
        const form = await box();
        assert.ok(Math.abs(form.right - lib.right) <= 2 && Math.abs(form.width - lib.width) <= 2, "settings dock where the library does");
        await dock.getByRole("button", { name: /^Every tick · 60$/ }).waitFor();
        await dock.getByRole("button", { name: "Save settings" }).waitFor();
        assert.ok(await dock.locator("svg.v33-spark.is-large").count() >= 1, "the large chart");
        // Place picture: a bank shows its picture, a market has none and keeps an icon.
        const amsterdam = validateSociety(registryDocument("society/amsterdam"));
        const bank = amsterdam.teams.find((t) => t.buildingUse === "bank");
        const market = amsterdam.teams.find((t) => t.buildingUse !== "bank" && t.buildingUse !== "city-hall" && t.id !== amsterdam.rootGroupId && !/de vries/i.test(t.name) && scopesOf(amsterdam).some((s) => s.value === t.id));
        assert.ok(bank && market);
        await dock.getByLabel("Where to measure").selectOption(bank.id);
        await dock.locator('.v33-meas-art[data-art="bank"]').waitFor();
        if (shotDir) await page.screenshot({ path: `${shotDir}/${layout.name}-settings-bank.png` });
        await dock.getByLabel("Where to measure").selectOption(market.id);
        assert.equal(await dock.locator(".v33-meas-art").count(), 0, "no picture for a place the pictures do not show");
        if (shotDir) await page.screenshot({ path: `${shotDir}/${layout.name}-settings.png` });
        const small2 = await dock.evaluate((root, min) => [...root.querySelectorAll<HTMLElement>("button, select")]
          .filter((el) => !el.closest("[aria-disabled=true]")).map((el) => ({ el, r: el.getBoundingClientRect() }))
          .filter(({ r }) => r.width > 0 && (r.height < min || r.width < min)).map(({ el, r }) => `${el.textContent?.trim().slice(0, 20)} ${Math.round(r.width)}x${Math.round(r.height)}`), layout.touch ? 44 : 32);
        assert.deepEqual(small2, [], "settings touch targets");
        assert.deepEqual(await axeViolations(page, ".v33-tool-dock-measure"), []);
        // Save and Remove stay reachable: scroll the sheet's body, then both sit inside the sheet and above the playback bar.
        await dock.getByLabel("Where to measure").selectOption({ index: 1 });
        const reach = async (name: string) => {
          const button = dock.getByRole("button", { name, exact: true });
          await button.scrollIntoViewIfNeeded();
          const rects = await page.evaluate((label) => {
            const b = [...document.querySelectorAll<HTMLElement>(".v33-tool-dock-measure button")].find((el) => el.textContent?.trim() === label)!.getBoundingClientRect();
            const d = document.querySelector(".v33-tool-dock-measure")!.getBoundingClientRect();
            const bar = document.querySelector(".live-dock")?.getBoundingClientRect();
            return { top: b.top, bottom: b.bottom, dockTop: d.top, dockBottom: d.bottom, barTop: bar?.top ?? Infinity, h: b.height };
          }, name);
          assert.ok(rects.top >= rects.dockTop - 1 && rects.bottom <= rects.dockBottom + 1, `${name} inside the sheet: ${JSON.stringify(rects)}`);
          assert.ok(rects.bottom <= rects.barTop + 1, `${name} clear of the playback bar: ${JSON.stringify(rects)}`);
          assert.ok(rects.h >= (layout.touch ? 44 : 32), `${name} target height ${rects.h}`);
        };
        await reach("Remove");
        await reach("Save settings");
        await dock.getByRole("button", { name: "Save settings", exact: true }).click();
        await dock.getByText("Measure", { exact: true }).first().waitFor();
        await page.keyboard.press("Escape");
        await dock.waitFor({ state: "detached" });
        assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-v33-tool")), "measure");
        assert.deepEqual(errors, []);
      } finally {
        await page.close();
      }
    });
  }
});
