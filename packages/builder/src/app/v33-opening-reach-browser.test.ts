// A story that opens close on its people (worldFocus.people) keeps their name tags clear of the controls over the
// view, so a plain click on a tag opens that person on every layout.
import assert from "node:assert/strict";
import { beforeAll, describe, test } from "vitest";
import type { Browser } from "playwright-core";
import { driver, launchChrome } from "../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../scripts/static-site-driver.ts";

const LAYOUTS = { desktop: [1440, 900], landscape: [1194, 834], portrait: [834, 1194], phone: [390, 844] } as const;

describe.skipIf(!driver)("Opening close-up", () => {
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

  for (const [layout, [width, height]] of Object.entries(LAYOUTS)) {
    test(`${layout}: a plain click on each opening tag opens that person`, { timeout: 180_000 }, async () => {
      const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
      try {
        // Started from Home, as a new visitor does: the session plays and the dock shows its rules note.
        await page.goto(site.origin);
        await page.locator('[data-action="start-template"][data-id="society-scene-covid-couple"]').click();
        const pane = page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]');
        await pane.waitFor({ timeout: 90_000 });
        const tag = page.getByRole("button", { name: "Inspect Mara", exact: true });
        await tag.waitFor({ state: "visible", timeout: 60_000 });
        await page.locator('.orbit-pane[data-opening="framed"]:not([data-camera-transition])').waitFor({ timeout: 60_000 });
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        // Every opening tag is the top element at its centre: no dock, card or map control over it.
        const covered = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".city-resident:not([hidden])")].flatMap((el) => {
          const r = el.getBoundingClientRect(), top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return el === top || el.contains(top) ? [] : [`${el.getAttribute("aria-label")} under ${top?.className || top?.tagName}`];
        }));
        assert.deepEqual(covered, []);
        await tag.click({ timeout: 5_000 });
        await page.locator('#inspector[data-entity]').getByText("Mara", { exact: false }).first().waitFor({ state: "visible", timeout: 10_000 });
      } finally {
        await page.close();
      }
    });
  }
});
