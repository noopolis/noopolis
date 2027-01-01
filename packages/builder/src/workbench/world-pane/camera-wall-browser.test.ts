// The wall of camera tiles frames the cameras' neighbourhood in the world behind it, without selecting a place or opening a
// cutaway, and leaving it gives the viewer their own view back, in every window size.
import assert from "node:assert/strict";
import { beforeAll, describe, onTestFinished, test } from "vitest";
import type { Browser } from "playwright-core";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { panel, station, watch } from "./camera-feed-test-support.ts";
import { openScene } from "./v33-browser-test-support.ts";

describe.skipIf(!driver)("V33 camera wall", () => {
  let browser: Browser;
  let site: StaticSite;
  beforeAll(async () => {
    browser = await launchChrome();
    site = await serveDist();
    return async () => { await browser.close(); await site.close(); };
  });

  for (const [width, height] of [[1440, 900], [834, 1194], [1194, 834], [390, 844]] as const) {
    test(`the wall frames the cameras' neighbourhood with no selection or cutaway, and leaving restores the view exactly at ${width}x${height}`, { timeout: 300_000 }, async () => {
      const { page, errors } = await openScene(browser, site.origin, station(), width, height);
      onTestFinished(() => page.close());
      const read = (): Promise<{ camera: string; cutaway: string; inspector: boolean }> => page.evaluate(() => {
        const pane = [...document.querySelectorAll<HTMLElement>(".orbit-pane")].find((el) => !el.closest(".v33-cam-render"));
        return { camera: pane?.dataset["camera"] ?? "", cutaway: pane?.dataset["cutaway"] ?? "", inspector: !!document.getElementById("inspector") };
      });
      const settled = async (): Promise<string> => {
        let last = "", still = 0;
        for (let i = 0; i < 120 && still < 6; i++) {
          await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => done())));
          const now = (await read()).camera;
          still = now === last ? still + 1 : 0;
          last = now;
        }
        return last;
      };
      await page.mouse.move(width * 0.5, height * 0.5);
      for (let i = 0; i < 50; i++) await page.mouse.wheel(0, 200);
      const before = await settled();
      await page.locator('[data-v33-tool="measure"]').click();
      await page.locator('[data-measure="systems"]').click();
      await panel(page).locator('[data-sys-card="services"]').click();
      const services = await settled();
      await panel(page).locator('[data-sys-card="feeds"]').click();
      await watch(page, "operator");
      await panel(page).locator('[data-feed-state="live"]').first().waitFor({ timeout: 60_000 });
      const framed = await settled();
      const during = await read();
      assert.notEqual(framed, services, "the wall moves the world to the cameras' neighbourhood");
      const scaleOf = (key: string): number => Number(key.split(" ")[2]);
      assert.ok(scaleOf(framed) > scaleOf(services) * 1.4, "the framing is tight: the world comes closer than the city view");
      const target = await page.getByLabel("Watching as").boundingBox();
      assert.ok(target && target.height >= 44, "the Watching as control keeps a 44px target");
      assert.equal(during.cutaway, "", "no cutaway opens");
      assert.equal(during.inspector, false, "no place is selected, so no inspector opens");
      for (let hops = 0; hops < 3 && !(await panel(page).locator('[data-sys-card="feeds"]').count()); hops++) await panel(page).getByRole("button", { name: "Back" }).click();
      await panel(page).locator('[data-sys-card="feeds"]').waitFor();
      assert.equal(await settled(), services, "leaving the wall restores the earlier view exactly");
      await panel(page).getByRole("button", { name: "Close Systems overview", exact: true }).click();
      assert.equal(await settled(), before, "closing the panel keeps the viewer's own view");
      assert.deepEqual(errors, []);
    });
  }
});
