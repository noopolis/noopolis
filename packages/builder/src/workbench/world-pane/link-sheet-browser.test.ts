// Linked simulations end to end on two saved worlds: Build > Systems > Shared weather asks Berlin to take Amsterdam's
// weather. Nothing crosses until Berlin itself accepts; then Berlin's session records exactly one receipt per hourly
// update after it accepted (link, sender tick) and Amsterdam none; once Berlin stops receiving and declines, it runs two
// more updates' time, and after a reload, with no new receipt and its own clock.
import assert from "node:assert/strict";
import { beforeAll, describe, test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { emptyWorkspace, validateSociety, type Society } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { linkDeliveries, prepareSession } from "../../simulation/live/index.ts";
import { loadEngine, must } from "../../simulation/world/world-test-support.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { playToTick } from "../../../scripts/time-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";
import { axeViolations, openBuild, settle } from "./v33-browser-test-support.ts";

const KEY = "noopolis.world-links.v1";

async function openWorld(page: Page, origin: string, world: Society, saved: Society[], seed: boolean): Promise<void> {
  const url = `${origin}canvas/?project=${world.id}#world`;
  if (seed) await openWithWorkspace(page, url, { ...emptyWorkspace(), active: world.id, societies: saved });
  else await page.goto(url);
  await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 120_000 });
  await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached", timeout: 120_000 });
  await settle(page);
}

async function openLinks(page: Page): Promise<void> {
  await openBuild(page);
  await page.locator('.v33-tool-dock-build [data-build-category="systems"]').click();
  const addSystem = page.getByRole("region", { name: "Add a system" });
  await addSystem.locator('[data-sys-card="linked"]:enabled').click();
  await page.getByRole("region", { name: "Linked simulations" }).waitFor({ state: "visible" });
}

// Build mode holds the clock: leave it before playing.
async function leaveBuild(page: Page): Promise<void> {
  const done = page.locator(".v33-tool-dock-build").getByRole("button", { name: "Done", exact: true });
  if (await done.count()) await done.click();
  await page.locator(".v33-tool-dock-build").waitFor({ state: "detached" });
}

// The link receipts the Events console lists for this session, once it has read the session through tick `through`.
async function receipts(page: Page, through: number): Promise<string[]> {
  await page.getByRole("button", { name: "Show events console" }).click();
  const events = page.locator("[data-events-console]");
  await events.waitFor({ state: "visible" });
  // Rows are in tick order and drawn only in view: the last one, scrolled to, carries the latest tick read.
  await page.waitForFunction((tick) => {
    const list = document.querySelector<HTMLElement>("[data-events-console] .ev-list");
    if (!list) return false;
    list.scrollTop = list.scrollHeight;
    const labels = [...list.querySelectorAll(".ev-tick small")].map((el) => Number(el.textContent?.slice(1)) - 1);
    return labels.length > 0 && Math.max(...labels) >= tick;
  }, through, { timeout: 240_000, polling: 250 });
  // The search filters after a pause in typing: wait until every row drawn matches, then until the list is whole again.
  const texts = (): string[] => [...document.querySelectorAll("[data-events-console] .ev-row .ev-text")].map((el) => el.textContent ?? "");
  await events.getByRole("searchbox", { name: "Search events" }).fill("link w");
  await page.waitForFunction(`(${texts.toString()})().every((text) => text.includes("link w"))`);
  const rows = await events.locator('.ev-row[data-type="rule"] .ev-text').allInnerTexts();
  await events.getByRole("searchbox", { name: "Search events" }).fill("");
  await page.waitForFunction(`(${texts.toString()})().some((text) => !text.includes("link w"))`);
  await page.getByRole("button", { name: "Show events console" }).click();
  // Receipts (`t<sender tick>`) and hand-backs to local weather (`local <cause> r<receiver tick>`).
  return rows.filter((text) => /^link w[a-z0-9]+ (t\d+|local \w+ r\d+)\b/.test(text)).map((text) => text.replace(/ · .*$/, ""));
}

describe.skipIf(!driver)("Linked simulations: shared weather between two saved worlds", () => {
  let browser: Browser;
  let site: StaticSite;
  beforeAll(async () => {
    browser = await launchChrome();
    site = await serveDist();
    return async () => { await browser.close(); await site.close(); };
  });

  test("Berlin takes Amsterdam's hourly weather only once it accepts, once per update, and nothing after it stops", { timeout: 900_000 }, async () => {
    // Cities open at 1x, 15 s a tick; at 300x the test clock's half-second steps play several ticks each.
    const fast = (id: string): Society => {
      const world = validateSociety(registryDocument("society/" + id));
      return { ...world, liveSession: { ...world.liveSession, speed: 300 } };
    };
    const amsterdam = fast("amsterdam"), berlin = fast("berlin");
    const sent = linkDeliveries(await loadEngine(), { id: "x", source: amsterdam.id, target: berlin.id, carries: "weather", every: 60, state: "active" },
      must(prepareSession(amsterdam).input));
    const berlinStart = must(prepareSession(berlin).input).settings.startMinute ?? 0;
    const clock = (minute: number): string => [Math.floor(minute / 60) % 24, Math.floor(minute) % 60].map((part) => String(part).padStart(2, "0")).join(":");
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
    await page.clock.install();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    try {
      await openWorld(page, site.origin, amsterdam, [amsterdam, berlin], true);
      await openLinks(page);
      const sheet = page.getByRole("region", { name: "Linked simulations" });
      // Setup: Weather, One-way and Every 1 h chosen; News and Two-way say why not.
      assert.equal(await sheet.getAttribute("data-link-sheet"), "setup");
      // Berlin is the only other saved city world (the workspace's team is not offered), so the route names it.
      assert.equal(await sheet.locator("[data-link-route]").textContent(), "Amsterdam→Weather · 1 h→Berlin");
      for (const [group, chosen] of [["What crosses over", "Weather"], ["Direction", "One-way"], ["Update speed", "Every 1 h"]] as const)
        assert.equal(await sheet.getByRole("group", { name: group }).locator('[aria-pressed="true"]').innerText(), chosen);
      assert.equal(await sheet.getByRole("button", { name: "News" }).getAttribute("title"), "This build has no newsroom model to send");
      assert.ok(await sheet.getByRole("button", { name: "Two-way" }).isDisabled());
      assert.equal(await sheet.getByRole("switch").evaluateAll((els) => els.map((el) => (el as HTMLInputElement).checked).join()), "true,true");
      // The sample is Amsterdam's real first update, as Node reads it.
      const sample = sheet.locator('[data-link-update="sample"]');
      await sample.waitFor({ timeout: 60_000 });
      assert.equal(await sample.locator("[data-link-temperature]").innerText(), Math.round(must(must(sent[0]).values["temperature"])) + " C");
      assert.deepEqual(await axeViolations(page, ".v33-link-sheet"), [], "setup AA");
      await sheet.getByRole("button", { name: "Activate link" }).click();
      // Activating only asks: the sender grants nothing, and its sheet waits for Berlin with no update claimed.
      await page.locator('[data-link-sheet="waiting"]').waitFor();
      const stored = async (): Promise<{ links: { id: string; source: string; target: string; every: number; state: string; from?: number }[];
        allows: Record<string, string[]>; received: Record<string, { rule: string }>; runs: Record<string, object[]> }> => JSON.parse(must(await page.evaluate((key) => localStorage.getItem(key), KEY)));
      const saved = await stored(), link = must(saved.links[0]);
      assert.deepEqual([link.source, link.target, link.every, link.state, saved.allows], [amsterdam.id, berlin.id, 60, "active", {}]);
      assert.equal(await sheet.locator("[data-link-update]").getAttribute("data-link-update"), "waiting");
      assert.match(await sheet.innerText(), /Waiting for Berlin to accept · No weather crosses yet/);
      assert.deepEqual(await axeViolations(page, ".v33-link-sheet"), [], "waiting AA");
      // Pause and resume keep the request.
      await sheet.getByRole("button", { name: "Pause link" }).click();
      await page.locator('[data-link-sheet="paused"]').waitFor();
      await sheet.getByRole("button", { name: "Resume link" }).click();
      await page.locator('[data-link-sheet="waiting"]').waitFor();
      await sheet.getByRole("button", { name: "Close Linked simulations" }).click();
      await leaveBuild(page);

      // The sender: past its 03:00 update its own session holds no receipt.
      await playToTick(page, 130);
      assert.deepEqual(await receipts(page, 122), []);

      // The receiver, not asked yet: nothing crosses, and its sheet asks instead of saying it receives.
      await openWorld(page, site.origin, berlin, [amsterdam, berlin], false);
      await playToTick(page, 130);
      assert.deepEqual(await receipts(page, 122), []);
      await openLinks(page);
      assert.equal(await sheet.getAttribute("data-link-sheet"), "request");
      assert.match(await sheet.innerText(), /Amsterdam asks to send hourly weather · Nothing crosses until you accept/);
      assert.doesNotMatch(await sheet.innerText(), /Receiving/);
      assert.deepEqual(await axeViolations(page, ".v33-link-sheet"), [], "request AA");
      // Berlin accepts at tick 130: its weather so far stays as played, and Amsterdam's 04:00 update (tick 361) is the
      // first to cross, once.
      await sheet.getByRole("button", { name: "Accept weather" }).click();
      await page.locator('[data-link-sheet="receiving"]').waitFor();
      assert.match(await sheet.innerText(), /Receiving hourly weather from Amsterdam/);
      await sheet.getByRole("button", { name: "Close Linked simulations" }).click();
      await leaveBuild(page);
      await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached", timeout: 120_000 });
      await playToTick(page, 380);
      assert.deepEqual(await receipts(page, 362), [`link ${link.id} t361`]);
      assert.equal(must((await stored()).received[link.id]).rule, `link_${link.id}_t361`, "the receipt the sender's sheet shows");
      // Berlin's sheet tells its own clock's time it applied the update apart from the minute of Amsterdam's computed
      // weather schedule it read: 04:00 on Amsterdam's schedule, not Amsterdam's live run.
      await openLinks(page);
      const applied = sheet.locator('[data-link-update="applied"]');
      await applied.waitFor({ timeout: 60_000 });
      assert.equal(await applied.getAttribute("data-link-rule"), `link_${link.id}_t361`);
      assert.equal(await applied.locator("[data-link-applied]").textContent(), `Applied in Berlin · ${clock(berlinStart + must(sent[2]).minute)} Berlin time`);
      assert.equal(await applied.locator("[data-link-computed]").textContent(), "Computed Amsterdam weather for 04:00 · Next computed for 05:00");
      assert.match(await applied.innerText(), /From Amsterdam weather schedule, not its live run/);
      // Berlin stops receiving at tick 380: the sheet asks again, its weather goes back to its own on tick 381 as one
      // recorded hand-back, and Amsterdam's 05:00 and 06:00 updates do not cross. Declining after records nothing more.
      await sheet.getByRole("button", { name: "Stop receiving" }).click();
      await page.locator('[data-link-sheet="request"]').waitFor();
      assert.deepEqual((await stored()).allows, {});
      await sheet.getByRole("button", { name: "Decline" }).click();
      await page.locator('[data-link-sheet="setup"]').waitFor();
      await sheet.getByRole("button", { name: "Close Linked simulations" }).click();
      await leaveBuild(page);
      assert.deepEqual([(await stored()).links, (await stored()).allows, (await stored()).received], [[], {}, {}]);
      await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached", timeout: 120_000 });
      await playToTick(page, 625);
      const history = [`link ${link.id} t361`, `link ${link.id} local stopped r380`];
      assert.deepEqual(await receipts(page, 605), history);
      // Berlin keeps the span it played, accepted at tick 130 and stopped at 380, so its run replays the same.
      assert.deepEqual((await stored()).runs, { [berlin.id]: [{ link: link.id, source: amsterdam.id, every: 60, from: 32.5, until: 95, cause: "stopped" }] });
      // After a reload Berlin's run holds that history once and records nothing new.
      await page.reload();
      await openWorld(page, site.origin, berlin, [amsterdam, berlin], false);
      await playToTick(page, 865);
      const after = await receipts(page, 845);
      assert.ok(after.every((row) => history.includes(row)) && new Set(after).size === after.length, after.join());
      assert.deepEqual(errors, []);
    } finally {
      await page.close();
    }
  });
});
