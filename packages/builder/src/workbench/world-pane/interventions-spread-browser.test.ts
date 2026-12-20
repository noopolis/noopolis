// Through the Berlin editor: Foreman reads a Building chat message and posts it to a room the network accepts and to
// one it denies. The Spread card counts the accepted post as the one repost, names its message and bulletin, and shows
// the denied post apart, never counted, in default and reduced motion.
import assert from "node:assert/strict";
import { beforeAll, describe, test } from "vitest";
import type { Browser } from "playwright-core";
import { repostNewsroom } from "../../simulation/scenarios/transmission-spread-test-support.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { openScene } from "./v33-browser-test-support.ts";
import { shot } from "./intervention-browser-test-support.ts";

describe.skipIf(!driver)("Interventions: accepted and denied posts in Spread", () => {
  let browser: Browser;
  let site: StaticSite;
  beforeAll(async () => {
    browser = await launchChrome();
    site = await serveDist();
    return async () => { await browser.close(); await site.close(); };
  });

  for (const motion of ["no-preference", "reduce"] as const) test(`${motion} motion: only the accepted post is a repost`, { timeout: 300_000 }, async () => {
    const { page, errors } = await openScene(browser, site.origin, repostNewsroom(), 1440, 900, (p) => p.emulateMedia({ reducedMotion: motion }));
    const play = page.getByRole("button", { name: "Play live simulation" });
    if (await play.isVisible()) await play.click();
    await page.waitForFunction(() => Number(document.querySelector<HTMLElement>(".live-dock")?.dataset["liveTick"]) >= 8, undefined, { timeout: 120_000, polling: 100 });
    await page.getByRole("button", { name: "Pause live simulation" }).click();
    const dock = page.locator(".v33-tool-dock-measure");
    await page.locator('[data-v33-tool="measure"]').click();
    await dock.locator('[data-measure="add"]').click();
    await dock.locator('[data-instrument="spread"][data-scope="city"]').first().click();
    await dock.locator('[data-measure="install"], [data-measure="save"]').click();
    await dock.locator('.v33-meas-card[data-instrument="spread"]').first().click();
    const row = page.locator('.v33-spread-row[data-bulletin="review-chat"]');
    await row.waitFor();
    const text = await row.innerText();
    assert.match(text, /1 repost with a source message/);
    assert.match(text, /foreman reposted message browser-agent:repost-newsroom, from review-chat/i);
    assert.doesNotMatch(text, /repost-unavailable, from/, "the denied post is no repost");
    assert.match(text, /1 denied post was never sent and not counted\./);
    await shot(page, motion, "spread");
    assert.deepEqual(errors, []);
    await page.close();
  });
});
