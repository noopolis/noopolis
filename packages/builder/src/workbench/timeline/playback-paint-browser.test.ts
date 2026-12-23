// The clock and the picture: a tick waits for its painted frame, so a slow renderer keeps up, but never for longer than
// the limit, so the clock goes on and Pause answers. The page's animation frames are withheld, the slowest renderer
// there is, which makes the wait the same on every machine. Live play and a replay go through the same gate.
import assert from "node:assert/strict";
import type { Page } from "playwright-core";
import { test } from "vitest";
import { emptyWorkspace, validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist } from "../../../scripts/static-site-driver.ts";
import { playToTick } from "../../../scripts/time-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";
import { PAINT_WAIT_MS } from "./playback-paint.ts";

const TICKS = 6;

/** Plays until `selector` has shown TICKS new values of `attribute`, pauses, and returns the time between them. */
async function gapsWhilePlaying(page: Page, selector: string, attribute: string): Promise<number[]> {
  const stamps = await page.evaluateHandle(([target, name]) => {
    const el = document.querySelector(target), seen: number[] = [];
    if (!el) throw new Error("Missing " + target);
    new MutationObserver(() => seen.push(performance.now())).observe(el, { attributeFilter: [name] });
    return seen;
  }, [selector, attribute] as const);
  await page.getByRole("button", { name: "Play live simulation" }).first().click();
  await page.waitForFunction(([seen, want]) => seen.length >= want, [stamps, TICKS] as const, { polling: 50 });
  await page.getByRole("button", { name: "Pause live simulation" }).first().click();
  await page.getByRole("button", { name: "Play live simulation" }).first().waitFor();
  const at = await stamps.jsonValue();
  return at.slice(1).map((time, i) => time - (at[i] ?? 0));
}

for (const motion of ["reduce", "no-preference"] as const) {
  test(`${motion} motion: with no frame painted, live play and a replay wait the limit each tick and go on`, { skip: !driver, timeout: 180_000 }, async (t) => {
    const browser = await launchChrome(), site = await serveDist();
    t.onTestFinished(async () => { await browser.close(); await site.close(); });
    const town = validateSociety(registryDocument("society/scene-covid-couple"));
    town.liveSession = { ...town.liveSession, speed: 300 };
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: motion });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await openWithWorkspace(page, `${site.origin}canvas/?project=${town.id}#world`, { ...emptyWorkspace(), active: town.id, societies: [town] });
    await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 90_000 });
    const pause = page.getByRole("button", { name: "Pause live simulation" });
    if (await pause.count()) await pause.first().click();
    // Three minutes at 12 ticks each, so the replay below has a past to play.
    await playToTick(page, 36, 17);
    await page.evaluate(() => { window.requestAnimationFrame = () => 0; });

    const live = await gapsWhilePlaying(page, ".live-dock", "data-live-tick");
    assert.ok(Math.min(...live) >= PAINT_WAIT_MS - 10, "each live tick waits for its picture: " + live.map(Math.round).join(", "));

    await page.getByRole("button", { name: "Show session activity" }).click();
    const activity = page.getByRole("region", { name: "Session activity" });
    await activity.locator(".activity-time-chip").click();
    await activity.getByLabel("Target time").fill("07:01");
    await activity.getByLabel("Target time").press("Enter");
    await page.locator(".live-replay-banner").waitFor();
    const replayed = await gapsWhilePlaying(page, ".live-replay-banner", "data-replay-tick");
    assert.ok(Math.min(...replayed) >= PAINT_WAIT_MS - 10, "each replayed tick waits for its picture: " + replayed.map(Math.round).join(", "));
    assert.deepEqual(errors, []);
  });
}
