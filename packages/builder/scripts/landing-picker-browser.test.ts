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


test.skipIf(!process.env.NOOPOLIS_PLAYWRIGHT)("a failed picker warm-up retries when New simulation is tapped", async () => {
  const site = await serveDist();
  const browser = await launchChrome();
  try {
    const page = await browser.newPage();
    let attempts = 0;
    let release = (): void => {};
    const held = new Promise<void>((done) => { release = done; });
    try {
      await page.route(/\/assets\/index-[^/]+\.js$/, async (route) => { await held; await route.continue(); });
      await page.route(/\/assets\/picker-boot-[^/]+\.js(?:\?.*)?$/, async (route) => {
        attempts++;
        if (attempts === 1) await route.abort();
        else await route.continue();
      });
      const firstFailed = page.waitForEvent("requestfailed", (request) => request.url().includes("/picker-boot-"));
      await page.goto(site.origin, { waitUntil: "commit" });
      await firstFailed;
      await page.locator("[data-landing-new]").click();
      const cities = page.locator("[data-early-picker]:visible").getByRole("tab", { name: /Cities/ });
      await cities.click();
      await cities.and(page.locator('[aria-selected="true"]')).waitFor();
      assert.equal(attempts, 2);
    } finally {
      release();
      await page.close();
    }
  } finally {
    await browser.close();
    await site.close();
  }
});

test.skipIf(!process.env.NOOPOLIS_PLAYWRIGHT)("picker covers wait until their rows approach the visible area", async () => {
  const site = await serveDist();
  const browser = await launchChrome();
  try {
    const page = await browser.newPage({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true });
    let release = (): void => {};
    const held = new Promise<void>((done) => { release = done; });
    try {
      await page.route(/\/assets\/index-[^/]+\.js$/, async (route) => { await held; await route.continue(); });
      await page.goto(site.origin + "?start=new", { waitUntil: "commit" });
      const early = page.locator("[data-early-picker]:visible");
      await early.locator(".ns-thumb[src]").first().waitFor();
      assert.equal(await early.locator(".ns-thumb").last().getAttribute("src"), null);
      release();
      const picker = page.locator("#blank-project");
      await picker.locator(".ns-thumb[src]").first().waitFor();
      assert.equal(await picker.locator(".ns-thumb").last().getAttribute("src"), null);
      const cover = picker.locator(".ns-thumb").nth(9);
      assert.equal(await cover.getAttribute("src"), null);
      await cover.evaluate((image) => image.scrollIntoView({ block: "nearest", behavior: "instant" }));
      await page.waitForFunction(() => {
        const image = document.querySelectorAll<HTMLImageElement>("#blank-project .ns-thumb")[9];
        return image?.complete && image.naturalWidth > 0;
      }, undefined, { timeout: 10_000 });
      assert.equal(await picker.locator(".ns-thumb").last().getAttribute("src"), null);
    } finally { release(); await page.close(); }
  } finally { await browser.close(); await site.close(); }
});
