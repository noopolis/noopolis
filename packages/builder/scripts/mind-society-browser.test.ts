// The mind run in the built app: three actor kinds, one headless Chrome each.
import assert from "node:assert/strict";
import { emptyWorkspace, validateSociety } from "@noopolis/model";
import { test } from "vitest";
import { driver, launchChrome } from "./chrome-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

const KEY = "sk-test-secret-do-not-log";

async function open(mode: string): Promise<{ page: import("playwright-core").Page; close: () => Promise<void> }> {
  const { registryDocument } = await import("../src/simulation/catalog/index.ts");
  const society = validateSociety(registryDocument("skin/metropolis"));
  const browser = await launchChrome();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const url = new URL("../dist/offline.html?page=canvas&project=" + society.id + "#world", import.meta.url);
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: society.id, societies: [society] });
  await page.locator(".orbit-pane[data-live-tick]").waitFor({ timeout: 90000 });
  await page.getByRole("button", { name: "Open mind run" }).click();
  await page.locator("form[aria-label='Mind run']").waitFor();
  await page.locator("select[name=mode]").selectOption(mode);
  await page.locator("input[name=key]").fill(KEY);
  return { page, close: () => browser.close() };
}

for (const mode of ["deterministic", "stochastic", "llm"] as const) {
  test(mode + " actors run the same three-agent society", { skip: !driver, timeout: 180000 }, async (t) => {
    const { page, close } = await open(mode);
    t.onTestFinished(close);
    if (mode === "llm") await page.locator("form[aria-label='Mind run']").screenshot({ path: "/tmp/mind-panel.png" });
    const before = await page.locator(".live-dock").getAttribute("data-live-tick");
    await page.getByRole("button", { name: "Start mind run" }).click();
    if (mode === "llm") {
      await page.locator("[data-mind-holding='true']").waitFor({ timeout: 60000 });
      assert.equal(await page.locator(".live-dock").getAttribute("data-live-tick"), before);
      await page.screenshot({ path: "/tmp/mind-city.png" });
    }
    await page.locator("[data-mind-log]", { hasText: mode === "llm" ? "kit printed" : "done" }).waitFor({ timeout: 60000 });
    const leaked = await page.evaluate((secret) => (JSON.stringify(localStorage) + location.href + document.body.innerText).includes(secret), KEY);
    assert.equal(leaked, false);
  });
}
