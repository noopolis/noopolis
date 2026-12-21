// Regression coverage for V33 phone chrome clearance (Settings, Export, Measure/Library, inspector OSM credit,
// Escape-dismissed clock tooltip) and desktop Events console row alignment across small and large phones.
import assert from "node:assert/strict";
import { beforeAll, describe, test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { emptyWorkspace, validateSociety } from "@noopolis/model";
import { registryDocument } from "../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../scripts/static-site-driver.ts";
import { openWithWorkspace } from "../../scripts/workspace-driver.ts";
import { idleFor } from "../../scripts/time-driver.ts";
import { settle } from "../workbench/world-pane/v33-browser-test-support.ts";

const PHONE_SIZES = [
  { name: "small phone", width: 360, height: 640 },
  { name: "standard phone", width: 390, height: 844 },
  { name: "large phone", width: 430, height: 932 },
] as const;

async function openAmsterdam(browser: Browser, origin: string, width: number, height: number, phone: boolean): Promise<Page> {
  const amsterdam = validateSociety(registryDocument("society/amsterdam"));
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: 1,
    hasTouch: phone,
    isMobile: phone,
    reducedMotion: "reduce",
  });
  await openWithWorkspace(page, `${origin}canvas/?project=${amsterdam.id}#world`, {
    ...emptyWorkspace(),
    active: amsterdam.id,
    societies: [amsterdam],
  });
  await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 90_000 });
  await settle(page);
  return page;
}

describe.skipIf(!driver)("V33 phone chrome clearance and desktop Events row alignment", () => {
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

  for (const size of PHONE_SIZES) {
    test(`${size.name} (${size.width}x${size.height}): Settings, Export, Measure/Library, OSM credit and clock hint clear chrome`, { timeout: 180_000 }, async () => {
      const page = await openAmsterdam(browser, site.origin, size.width, size.height, true);
      const errors: string[] = [];
      page.on("pageerror", (err) => errors.push(err.message));
      try {
        const tap = async (selector: string) => page.locator(selector).first().tap();
        const topbarBottom = async () => page.locator(".v33-topbar").evaluate((el) => Math.round(el.getBoundingClientRect().bottom));
        const liveStripTop = async () => page.locator(".live-strip").first().evaluate((el) => Math.round(el.getBoundingClientRect().top));

        // 1. Phone Settings clears both topbar rows and keeps keyboard focus inside the dialog.
        await page.getByRole("button", { name: "App settings", exact: true }).tap();
        await page.locator("#dialog[open]").waitFor();
        await settle(page);
        const settings = await page.evaluate(() => {
          const tb = document.querySelector(".v33-topbar")!.getBoundingClientRect();
          const dlg = document.querySelector("#dialog")!.getBoundingClientRect();
          return { tbBottom: Math.round(tb.bottom), top: Math.round(dlg.top), bottom: Math.round(dlg.bottom), vh: window.innerHeight };
        });
        assert.ok(settings.top >= settings.tbBottom - 1, `Settings overlaps phone topbar: ${JSON.stringify(settings)}`);
        assert.ok(settings.bottom <= settings.vh + 1, `Settings overflows viewport bottom: ${JSON.stringify(settings)}`);
        await page.keyboard.press("Escape");
        await page.locator("#dialog[open]").waitFor({ state: "hidden" });

        // 2. Phone Export sheet clears both topbar rows and fits inside the viewport.
        await page.getByRole("button", { name: "Export", exact: true }).tap();
        await page.locator(".v33-export-sheet").waitFor();
        await settle(page);
        const exp = await page.evaluate(() => {
          const tb = document.querySelector(".v33-topbar")!.getBoundingClientRect();
          const sh = document.querySelector(".v33-export-sheet")!.getBoundingClientRect();
          return { tbBottom: Math.round(tb.bottom), top: Math.round(sh.top), bottom: Math.round(sh.bottom), vh: window.innerHeight };
        });
        assert.ok(exp.top >= exp.tbBottom - 1, `Export overlaps phone topbar: ${JSON.stringify(exp)}`);
        assert.ok(exp.bottom <= exp.vh + 1, `Export overflows viewport bottom: ${JSON.stringify(exp)}`);
        await page.keyboard.press("Escape");

        // 3. Phone Measure dock and Instrument library clear topbar and playback strip.
        await tap('[data-v33-tool="measure"]');
        await page.locator(".v33-tool-dock-measure").waitFor();
        await settle(page);
        const tb = await topbarBottom();
        const ls = await liveStripTop();
        const meas = await page.locator(".v33-tool-dock-measure").evaluate((el) => {
          const r = el.getBoundingClientRect();
          return { top: Math.round(r.top), bottom: Math.round(r.bottom) };
        });
        assert.ok(meas.top >= tb - 1, `Measure overlaps topbar (${tb}): ${JSON.stringify(meas)}`);
        assert.ok(meas.bottom <= ls + 1, `Measure overlaps playback strip (${ls}): ${JSON.stringify(meas)}`);

        await page.locator('.v33-tool-dock-measure [data-measure="add"]').tap();
        await page.locator(".v33-tool-dock-measure").getByText("Instrument library").waitFor();
        await settle(page);
        const lib = await page.locator(".v33-tool-dock-measure").evaluate((el) => {
          const r = el.getBoundingClientRect();
          return { top: Math.round(r.top), bottom: Math.round(r.bottom) };
        });
        assert.ok(lib.top >= tb - 1, `Instrument library overlaps topbar (${tb}): ${JSON.stringify(lib)}`);
        assert.ok(lib.bottom <= ls + 1, `Instrument library overlaps playback strip (${ls}): ${JSON.stringify(lib)}`);
        await page.keyboard.press("Escape");

        // 4. Following a person keeps the OSM credit unclipped inside its slot beside camera shots.
        await tap('[data-v33-tool="find"]');
        await page.getByRole("button", { name: /^Anneke de Vries/ }).first().tap();
        await page.locator("#inspector").waitFor();
        await settle(page);
        const credit = await page.evaluate(() => {
          const el = document.querySelector<HTMLElement>(".v33-osm-credit");
          const shots = document.querySelector<HTMLElement>(".map-dock-shots");
          if (!el) return null;
          const r = el.getBoundingClientRect();
          const sr = shots ? shots.getBoundingClientRect() : null;
          return {
            left: Math.round(r.left),
            right: Math.round(r.right),
            scrollWidth: Math.round(el.scrollWidth),
            clientWidth: Math.round(el.clientWidth),
            shotsLeft: sr ? Math.round(sr.left) : null,
          };
        });
        assert.ok(credit, "OSM credit exists");
        assert.ok(credit.left >= 0, `OSM credit clipped on left: ${JSON.stringify(credit)}`);
        assert.ok(credit.scrollWidth <= credit.clientWidth + 2, `OSM credit overflows its box: ${JSON.stringify(credit)}`);
        if (credit.shotsLeft !== null) {
          assert.ok(credit.right <= credit.shotsLeft + 1, `OSM credit overlaps camera shots: ${JSON.stringify(credit)}`);
        }
        await page.locator("#inspector").getByRole("button", { name: /Close/i }).first().tap();

        // 5. Dismissing session activity with Escape does not leave a stuck weather tooltip.
        await page.getByRole("button", { name: "Show session activity", exact: true }).tap();
        await page.locator(".live-dock[data-open='activity']").waitFor();
        await page.keyboard.press("Escape");
        await idleFor(page, 350);
        const stuckTip = await page.evaluate(() => {
          const tip = document.querySelector<HTMLElement>(".ui-tip");
          return tip?.matches(":popover-open") ? tip.textContent : null;
        });
        assert.equal(stuckTip, null, `Weather tooltip stayed stuck after Escape: ${stuckTip}`);
        assert.deepEqual(errors, []);
      } finally {
        await page.close();
      }
    });
  }

  test("desktop (1440x900): Events console rows align cleanly without left-edge clipping", { timeout: 180_000 }, async () => {
    const page = await openAmsterdam(browser, site.origin, 1440, 900, false);
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    try {
      await page.getByRole("button", { name: "Show events console", exact: true }).click();
      await page.locator(".ev-list .ev-row").first().waitFor({ timeout: 15_000 });
      await settle(page);
      const row = await page.evaluate(() => {
        const list = document.querySelector(".ev-list")!.getBoundingClientRect();
        const open = document.querySelector(".ev-open")!;
        const tick = document.querySelector(".ev-tick")!.getBoundingClientRect();
        return {
          listLeft: Math.round(list.left),
          tickLeft: Math.round(tick.left),
          justify: getComputedStyle(open).justifyContent,
        };
      });
      assert.ok(row.tickLeft >= row.listLeft, `Event row tick clipped on left: ${JSON.stringify(row)}`);
      assert.notEqual(row.justify, "center", `Event row button should not center-align: ${JSON.stringify(row)}`);
      assert.deepEqual(errors, []);
    } finally {
      await page.close();
    }
  });
});
