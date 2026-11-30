import assert from "node:assert/strict";
import { test } from "vitest";
import type { Browser } from "playwright-core";
import { driver, launchChrome, playwrightDisabledFeatures } from "./chrome-driver.ts";

const switches = async (browser: Browser): Promise<string[]> => {
  const page = await browser.newPage();
  await page.goto("chrome://version");
  const line = (await page.locator("#command_line").textContent()) ?? "";
  return line.split(" ").filter(arg => arg.startsWith("--disable-features="));
};

test("the driver keeps Playwright's disabled features in the one --disable-features switch Chrome reads",
  { skip: !driver, timeout: 30000 }, async t => {
    const { chromium } = (await import(driver ?? "playwright-core")) as typeof import("playwright-core");
    const plain = await chromium.launch({ channel: "chrome", headless: true });
    t.onTestFinished(() => plain.close());
    assert.deepEqual(await switches(plain), ["--disable-features=" + playwrightDisabledFeatures.join(",")],
      "Playwright changed its disabled features; copy its list into chrome-driver.ts");
    const ours = await launchChrome();
    t.onTestFinished(() => ours.close());
    const [only, ...rest] = await switches(ours);
    assert.deepEqual(rest, []);
    const features = only?.split("=")[1]?.split(",") ?? [];
    for (const feature of playwrightDisabledFeatures) assert.ok(features.includes(feature), feature);
    assert.equal(features.includes("MacAppCodeSignClone"), process.platform === "darwin");
  });
