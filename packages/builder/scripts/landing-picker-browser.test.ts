import assert from "node:assert/strict";
import { test } from "vitest";
import { launchChrome } from "./chrome-driver.ts";
import { serveDist } from "./static-site-driver.ts";

test.skipIf(!process.env.NOOPOLIS_PLAYWRIGHT)("the landing link opens the picker once while the app download is held", async () => {
  const site = await serveDist();
  const browser = await launchChrome();
  try {
    const page = await browser.newPage();
    let release = (): void => {};
    const held = new Promise<void>((done) => { release = done; });
    try {
      await page.route(/\/assets\/index-[^/]+\.js$/, async (route) => { await held; await route.continue(); });
      await page.goto(site.origin, { waitUntil: "commit" });
      const timeOrigin = await page.evaluate(() => performance.timeOrigin);
      await page.locator("[data-landing-new]").click();
      await page.locator("[data-early-picker]:visible").getByRole("tab", { name: /Cities/ }).click();
      assert.equal(await page.evaluate(() => performance.timeOrigin), timeOrigin);
      assert.equal(new URL(page.url()).searchParams.get("start"), "new");
      release();
      await page.locator("#blank-project").waitFor();
      await page.goBack();
      await page.locator('.welcome-tools button[data-id="new"]').waitFor();
      assert.equal(new URL(page.url()).searchParams.has("start"), false);
    } finally {
      release();
      await page.close();
    }
  } finally {
    await browser.close();
    await site.close();
  }
});
