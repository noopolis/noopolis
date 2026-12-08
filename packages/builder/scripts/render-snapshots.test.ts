import { beforeAll, describe, test } from "vitest";
import type { Browser } from "playwright-core";
import { dressings, matchBaseline, renderSkin, skins } from "./render-snapshot.ts";
import { launchChrome } from "./chrome-driver.ts";

const driver = process.env.NOOPOLIS_PLAYWRIGHT;

// One golden image per skin protects the renderers and panes while they are rewritten.
describe.skipIf(!driver)("each skin preset renders the same world as its committed snapshot", () => {
  let browser: Browser;
  beforeAll(async () => {
    // Linux baselines are SwiftShader renders: a GPU's output varies by driver, and Vulkan on the CI runner's card
    // breaks the volumetric clouds into grain.
    browser = await launchChrome({}, process.platform === "linux" ? "software" : "env");
    return () => browser.close();
  });
  for (const skin of skins)
    test(skin, { timeout: 60_000 }, async () => {
      await matchBaseline(skin, await renderSkin(browser, skin));
    });
  for (const { name, preset, skin } of dressings)
    test(name, { timeout: 60_000 }, async () => {
      await matchBaseline(name, await renderSkin(browser, preset, skin));
    });
});
