import { beforeAll, describe, test } from "vitest";
import type { Browser } from "playwright-core";
import { matchBaseline, renderSkin, skins } from "./render-snapshot.ts";

const driver = process.env.NOOPOLIS_PLAYWRIGHT;

// One golden image per skin protects the renderers and panes while they are rewritten.
describe.skipIf(!driver)("each skin preset renders the same world as its committed snapshot", () => {
  let browser: Browser;
  beforeAll(async () => {
    const { chromium } = (await import(driver ?? "playwright-core")) as typeof import("playwright-core");
    browser = await chromium.launch({ channel: "chrome", headless: true });
    return () => browser.close();
  });
  for (const skin of skins)
    test(skin, { timeout: 60_000 }, async () => {
      await matchBaseline(skin, await renderSkin(browser, skin));
    });
});
