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
import { installPacedClock, playToTick } from "../../../scripts/time-driver.ts";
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

// The link rules the Events console lists for this session, as `<rule id>@<tick>`, once it has read the session's
// record through tick `through`: receipts (`t<sender tick>`) and hand-backs to local weather (`local_<cause>_r<tick>`).
async function receipts(page: Page, through: number): Promise<string[]> {
  await page.getByRole("button", { name: "Show events console" }).click();
  const events = page.locator("[data-events-console]");
  await events.waitFor({ state: "visible" });
  await page.waitForFunction((tick) => Number(document.querySelector("[data-events-console]")?.getAttribute("data-read-tick")) >= tick,
    through, { timeout: 240_000, polling: 250 });
  // The search filters after a pause in typing: wait until every row drawn matches, then until the list is whole again.
  const texts = (): string[] => [...document.querySelectorAll("[data-events-console] .ev-row .ev-text")].map((el) => el.textContent ?? "");
  await events.getByRole("searchbox", { name: "Search events" }).fill("link w");
  await page.waitForFunction(`(${texts.toString()})().every((text) => text.includes("link w"))`);
  const rows = await events.locator('.ev-row[data-type="rule"]').allInnerTexts();
  await events.getByRole("searchbox", { name: "Search events" }).fill("");
  await page.waitForFunction(`(${texts.toString()})().some((text) => !text.includes("link w"))`);
  await page.getByRole("button", { name: "Show events console" }).click();
  return rows.flatMap((text) => {
    const rule = /^link_w[a-z0-9]+_(t\d+|local_[a-z]+_r\d+)$/m.exec(text)?.[0], tick = /T([\d,]+)/.exec(text)?.[1];
    return rule && tick ? [`${rule}@${Number(tick.replaceAll(",", "")) - 1}`] : [];
  });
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
      // A link carries weather, and nobody in the crowd sends, reads or answers it: the residents stay, the crowd does not.
      delete world.population;
      return { ...world, liveSession: { ...world.liveSession, speed: 300 } };
    };
    const amsterdam = fast("amsterdam"), berlin = fast("berlin");
    const sent = linkDeliveries(await loadEngine(), { id: "x", source: amsterdam.id, target: berlin.id, carries: "weather", every: 60, state: "active" },
      must(prepareSession(amsterdam).input));
    const berlinStart = must(prepareSession(berlin).input).settings.startMinute ?? 0;
    const clock = (minute: number): string => [Math.floor(minute / 60) % 24, Math.floor(minute) % 60].map((part) => String(part).padStart(2, "0")).join(":");
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
    await installPacedClock(page);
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
      await sheet.locator('[data-link-update="waiting"]').waitFor();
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
      await playToTick(page, 130, 50, { passing: "undrawn" });
      assert.deepEqual(await receipts(page, 122), []);

      // The receiver, not asked yet: nothing crosses, and its sheet asks instead of saying it receives.
      await openWorld(page, site.origin, berlin, [amsterdam, berlin], false);
      await playToTick(page, 130, 50, { passing: "undrawn" });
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
      await playToTick(page, 380, 50, { passing: "undrawn" });
      assert.deepEqual(await receipts(page, 362), [`link_${link.id}_t361@361`]);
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
      // The run writes down why its link ended when it takes the change in. Declined before that, it finds no link at all.
      await page.waitForFunction(([key, id]) => (JSON.parse(localStorage.getItem(key) ?? "{}") as { runs?: Record<string, { cause?: string }[]> }).runs?.[id]?.[0]?.cause === "stopped",
        [KEY, berlin.id] as const, { timeout: 60_000 });
      await sheet.getByRole("button", { name: "Decline" }).click();
      await page.locator('[data-link-sheet="setup"]').waitFor();
      await sheet.getByRole("button", { name: "Close Linked simulations" }).click();
      await leaveBuild(page);
      assert.deepEqual([(await stored()).links, (await stored()).allows, (await stored()).received], [[], {}, {}]);
      await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached", timeout: 120_000 });
      await playToTick(page, 625, 50, { passing: "undrawn" });
      const history = [`link_${link.id}_t361@361`, `link_${link.id}_local_stopped_r380@381`];
      assert.deepEqual(await receipts(page, 605), history);
      // Berlin keeps the span it played, accepted at tick 130 and stopped at 380, so its run replays the same.
      assert.deepEqual((await stored()).runs, { [berlin.id]: [{ link: link.id, source: amsterdam.id, every: 60, from: 32.5, until: 95, cause: "stopped" }] });
      await page.reload();
      await openWorld(page, site.origin, berlin, [amsterdam, berlin], false);
      await playToTick(page, 865, 50, { passing: "undrawn" });
      // After a reload the run resumes by a jump over both: its record holds each once, on its own tick, and nothing new.
      assert.deepEqual(await receipts(page, 845), history);
      assert.deepEqual(errors, []);
    } finally {
      await page.close();
    }
  });
});
