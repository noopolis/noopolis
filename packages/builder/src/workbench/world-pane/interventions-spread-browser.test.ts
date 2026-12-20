// Through the Berlin editor: Foreman reads a Building chat message and posts it to a room the network accepts and to
// one it denies. The Spread card counts the accepted post as the one repost, names its message and bulletin, and shows
// the denied post apart, never counted, in default and reduced motion. The page publishes both posts as the network
// returned them, with the quoting text and no other post (Foreman's own talk stays out), so a share with an invented id
// finds no post behind it.

interface Published { tick: number; minute?: number; events: SimEvent[]; messages?: NetworkPost[] }
declare global { interface Window { __posts: Published | null } }
function watch(): void {
  window.__posts = null;
  window.addEventListener("noopolis-live-transmissions", (event) => { window.__posts = (event as CustomEvent<Published>).detail; });
}
import assert from "node:assert/strict";
import { beforeAll, describe, test } from "vitest";
import type { Browser } from "playwright-core";
import { REPOST_TEXT, repostNewsroom } from "../../simulation/scenarios/transmission-spread-test-support.ts";
import { backedShare, type NetworkPost, type SimEvent } from "../../simulation/live/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { openScene } from "./v33-browser-test-support.ts";
import { jumpTo, shot } from "./intervention-browser-test-support.ts";

describe.skipIf(!driver)("Interventions: accepted and denied posts in Spread", () => {
  let browser: Browser;
  let site: StaticSite;
  beforeAll(async () => {
    browser = await launchChrome();
    site = await serveDist();
    return async () => { await browser.close(); await site.close(); };
  });

  for (const motion of ["no-preference", "reduce"] as const) test(`${motion} motion: only the accepted post is a repost`, { timeout: 300_000 }, async () => {
    const { page, errors } = await openScene(browser, site.origin, repostNewsroom(), 1440, 900, async (p) => { await p.emulateMedia({ reducedMotion: motion }); await p.addInitScript(watch); });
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
    const published = (await page.evaluate(() => window.__posts))!;
    assert.deepEqual(published.messages?.map((m) => [m.id, m.status, m.from, m.text]), [
      ["browser-agent:repost-newsroom", "delivered", "foreman", REPOST_TEXT], ["browser-agent:repost-unavailable", "denied", "foreman", REPOST_TEXT]],
    "only posts quoting the bulletin, never Foreman's own talk");
    const shares = published.events.filter((e) => e.kind === "transmission.shared");
    const invented = { ...shares[0]!, payload: { ...shares[0]!.payload, value: { ...(shares[0]!.payload.value as object), messageId: "browser-agent:made-up" } } };
    assert.deepEqual([...shares, invented].map((e) => backedShare(e, published.messages ?? [])), [true, false, false], "only the accepted post counts, once");
    // The timeline back before either post, on frames the playback recorded: the page shows that tick's ledger only.
    await jumpTo(page, "09:15");
    await page.waitForFunction(() => (window.__posts?.tick ?? 1e9) < 4, undefined, { timeout: 60_000 })
      .catch(async () => assert.fail("no replayed tick was published: " + JSON.stringify(await page.evaluate(() => [window.__posts?.tick, window.__posts?.minute]))));
    const replayed = (await page.evaluate(() => window.__posts))!;
    assert.ok(replayed.events.every((e) => (e.payload.tick ?? 0) <= replayed.tick), "no event past the replayed tick");
    assert.deepEqual([replayed.events.filter((e) => e.kind === "transmission.shared"), replayed.messages], [[], []], "no post before it was sent");
    assert.deepEqual(errors, []);
    await page.close();
  });
});
