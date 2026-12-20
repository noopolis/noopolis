// The map header keeps the back link, the project name, Export and Settings apart and pressable at every layout,
// with a short name or a long one: a long name shortens inside its own button and keeps its full accessible name.
import assert from "node:assert/strict";
import { beforeAll, describe, test } from "vitest";
import type { Browser } from "playwright-core";
import { emptyWorkspace, validateSociety } from "@noopolis/model";
import { registryDocument } from "../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../scripts/static-site-driver.ts";
import { openWithWorkspace } from "../../scripts/workspace-driver.ts";

const LAYOUTS = [[320, 568], [390, 844], [834, 1194], [1194, 834], [1440, 900]] as const;
const CONTROLS = [".v33-back", ".v33-project-trigger", ".v33-export-btn", ".v33-settings-btn"] as const;
const LONG = "Covid 2020 couple, Almagro: the first lockdown week over Avenida Rivadavia";

describe.skipIf(!driver)("Map header names", () => {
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

  test("short and long project names keep every header control whole, apart and pressable", { timeout: 240_000 }, async () => {
    const amsterdam = validateSociety(registryDocument("society/amsterdam"));
    for (const name of [amsterdam.name, LONG]) {
      for (const [width, height] of LAYOUTS) {
        const at = `${width}px "${name.slice(0, 12)}"`;
        const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: width < 1000, isMobile: width < 1000 });
        try {
          const society = { ...amsterdam, name };
          await openWithWorkspace(page, `${site.origin}canvas/?project=${society.id}#world`, { ...emptyWorkspace(), active: society.id, societies: [society] });
          const trigger = page.locator(".v33-project-trigger");
          await trigger.waitFor();
          await page.evaluate(() => document.fonts.ready);
          const boxes = await page.evaluate((selectors) => selectors.map((selector) => {
            const el = document.querySelector(selector)!, r = el.getBoundingClientRect();
            const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            return { selector, left: r.left, right: r.right, top: r.top, bottom: r.bottom,
              inside: r.left >= 0 && r.right <= innerWidth && r.top >= 0, hit: el === top || el.contains(top) };
          }), [...CONTROLS]);
          for (const box of boxes) assert.deepEqual(box, { ...box, inside: true, hit: true }, `${at}: ${box.selector}`);
          for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) {
            const apart = a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5;
            assert.ok(apart, `${at}: ${a.selector} overlaps ${b.selector}`);
          }
          // The name stays inside its button, shortened when it must be, and its full text is still the button's name.
          const plate = await page.evaluate(() => {
            const button = document.querySelector(".v33-project-trigger")!.getBoundingClientRect();
            const text = document.querySelector(".v33-project-trigger .project-nameplate")!.getBoundingClientRect();
            return { within: text.left >= button.left - 0.5 && text.right <= button.right + 0.5 };
          });
          assert.deepEqual(plate, { within: true }, `${at}: project name inside its button`);
          assert.equal(await trigger.getAttribute("aria-label"), "Project menu: " + name, `${at}: full accessible name`);
          await trigger.click();
          await page.getByRole("menu").waitFor({ state: "visible" });
          await page.keyboard.press("Escape");
          await page.getByRole("menu").waitFor({ state: "hidden" });
        } finally {
          await page.close();
        }
      }
    }
  });
});
