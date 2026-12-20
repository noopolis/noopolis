// What if on Brewed Awakening (Design-Board v33 fork, whatifarm, staffpair): pause the café, add one extra worker
// from now, run both paths in workers and read the result. The live run keeps its tick and stays paused, the
// unchanged control matches arm A tick for tick, and staff on shift rises by the one person added. After a reload,
// a closure during the morning opens both arms on the run's own money, with its receipt, and sells nothing while shut.
// NOOPOLIS_WHATIF_SHOTS=<folder> captures the setup and the result at four sizes.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { beforeAll, describe, test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { startingCivics, validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { axeViolations, openScene } from "../world-pane/v33-browser-test-support.ts";

const shots = process.env["NOOPOLIS_WHATIF_SHOTS"];
const SIZES = [[1440, 900], [1024, 768], [768, 1024], [390, 844]] as const;
/** Everything the page keeps for its runs: local storage and every saved-run store (holdings, money ledger, run id). */
const savedState = (page: Page): Promise<string> => page.evaluate(async () => {
  const replacer = (_: string, value: unknown): unknown => (value instanceof Map ? { map: [...value.entries()] } : value);
  const db = await new Promise<IDBDatabase>((done, fail) => { const r = indexedDB.open("noopolis-saved-runs", 1); r.onsuccess = () => done(r.result); r.onerror = () => fail(r.error); });
  const stores: Record<string, unknown> = {};
  for (const name of [...db.objectStoreNames]) {
    stores[name] = await new Promise((done) => { const r = db.transaction(name).objectStore(name).getAll(); r.onsuccess = () => done(r.result); r.onerror = () => done("unreadable"); });
  }
  db.close();
  return JSON.stringify({ local: Object.fromEntries(Object.keys(localStorage).sort().map((key) => [key, localStorage.getItem(key)])), stores }, replacer);
});
const liveTick = async (page: Page): Promise<number> => Number(await page.locator(".live-dock").getAttribute("data-live-tick"));

async function shoot(page: Page, name: string, facts: Record<string, unknown>): Promise<void> {
  if (!shots) return;
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    await page.locator("#inspector").scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${shots}/${name}-${width}x${height}.png` });
    facts[`${name}-${width}x${height}-axe`] = (await axeViolations(page, "#inspector")).length;
  }
  await page.setViewportSize({ width: SIZES[0][0], height: SIZES[0][1] });
}

/** Plays at the fastest speed until the dock passes `tick`, then pauses and waits for the paused frame. */
async function playPast(page: Page, tick: number): Promise<number> {
  await page.getByRole("button", { name: "Play live simulation" }).click();
  await page.waitForFunction((at) => Number(document.querySelector<HTMLElement>(".live-dock")?.dataset["liveTick"]) >= at, tick, { timeout: 120_000, polling: 100 });
  await page.getByRole("button", { name: "Pause live simulation" }).click();
  await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached" });
  return liveTick(page);
}
async function fastest(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Show session activity" }).click();
  await page.getByRole("region", { name: "Session activity" }).getByRole("radiogroup", { name: "Playback speed" }).getByRole("radio").last().click();
  await page.getByRole("button", { name: "Close session panel" }).click();
}
/** Goes to one of the setup's three steps. */
async function step(page: Page, id: "moment" | "arms" | "measure"): Promise<void> {
  await page.locator(`#inspector [data-v33-branch-step="${id}"]`).click();
  await page.locator(`#inspector [data-v33-branch-step="${id}"][aria-current="step"]`).waitFor();
}
async function openWhatIf(page: Page): Promise<void> {
  await page.locator('[data-v33-tool="find"]').click();
  const find = page.locator(".v33-tool-dock-find");
  await find.getByRole("searchbox").fill("Brewed Awakening");
  await find.locator(".v33-dock-row:not([data-action='follow-agent'])", { hasText: "Brewed Awakening" }).first().click();
  await page.locator('#inspector [data-v33-place-nav="what-if"]').click();
  await page.locator('#inspector[data-v33-view="whatif"]').waitFor();
}

describe.skipIf(!driver)("V33 place What if", () => {
  let browser: Browser;
  let site: StaticSite;
  beforeAll(async () => {
    browser = await launchChrome();
    site = await serveDist();
    return async () => {
      await browser.close();
      await site.close();
    };
  });

  test("an extra worker at the café: matched control, one changed input, original run untouched", { timeout: 600_000 }, async () => {
    const base = validateSociety(registryDocument("society/scene-brewed-awakening"));
    // The run starts at 12:20 so the moment falls near the lunch rush after a short history.
    const society = validateSociety({ ...base, liveSession: { ...base.liveSession, startMinute: 12 * 60 + 20 } });
    const { page, errors } = await openScene(browser, site.origin, society);
    const facts: Record<string, unknown> = {};
    if (shots) await mkdir(shots, { recursive: true });
    try {
      await page.getByRole("button", { name: "Show session activity" }).click();
      await page.getByRole("region", { name: "Session activity" }).getByRole("radiogroup", { name: "Playback speed" }).getByRole("radio").last().click();
      await page.getByRole("button", { name: "Close session panel" }).click();
      await page.getByRole("button", { name: "Play live simulation" }).click();
      await page.waitForFunction(() => Number(document.querySelector<HTMLElement>(".live-dock")?.dataset["liveTick"]) >= 60, null, { timeout: 120_000, polling: 100 });
      await page.getByRole("button", { name: "Pause live simulation" }).click();
      await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached" });
      const paused = await liveTick(page);
      await page.locator('[data-v33-tool="find"]').click();
      const find = page.locator(".v33-tool-dock-find");
      await find.getByRole("searchbox").fill("Brewed Awakening");
      await find.locator(".v33-dock-row:not([data-action='follow-agent'])", { hasText: "Brewed Awakening" }).first().click();
      const sheet = page.locator("#inspector");
      await sheet.locator('[data-v33-place-nav="what-if"]').click();
      await page.locator('#inspector[data-v33-view="whatif"]').waitFor();
      // The moment is the newest frame the paused view drew, which can land just after the sheet opens.
      await sheet.locator('[data-v33-branch="moment"] b', { hasText: /^Now/ }).waitFor();
      const moment = await sheet.locator('[data-v33-branch="moment"] b').innerText();
      assert.match(moment, new RegExp("^Now · \\d\\d:\\d\\d · tick " + await liveTick(page) + "$"));
      assert.equal(await sheet.locator('[data-v33-branch="steps"] small').innerText(), "Step 1 of 3");
      await step(page, "arms");
      assert.equal(await sheet.locator('[data-v33-branch-kind="staff"]').getAttribute("aria-pressed"), "true");
      assert.equal(await sheet.locator('[data-v33-branch-kind="message"]').isDisabled(), true, "a message reaches no one in arms that run no minds");
      const worker = await sheet.locator(".v33-branch-field select option:checked").innerText();
      facts["moment"] = moment;
      facts["worker"] = worker;
      facts["change"] = await sheet.locator('[data-v33-branch="change"]').innerText();
      await shoot(page, "setup", facts);
      await step(page, "measure");

      const kept = await savedState(page);
      const started = Date.now();
      await sheet.locator('[data-v33-branch="start"]').click();
      await sheet.locator('[data-v33-branch="headline"]').waitFor({ timeout: 480_000 });
      facts["wallSeconds"] = (Date.now() - started) / 1000;
      // The original run kept its tick, its saved money, run id and every stored value, and stayed paused.
      const after = await savedState(page);
      facts["savedStateBytes"] = kept.length;
      assert.equal(after, kept, "branching changes nothing the live run keeps");
      assert.equal(await liveTick(page), paused, "live tick unchanged");
      await page.getByRole("button", { name: "Play live simulation" }).waitFor();
      const history = await sheet.locator('[data-v33-branch="history"]').innerText();
      assert.doesNotMatch(history, /Not a clean fork/, "same history and matched control");
      const staff = sheet.getByRole("group", { name: "Staff on shift" });
      const staffRow = await staff.innerText();
      const count = async (arm: string): Promise<number> => Number((await staff.locator(`[data-arm="${arm}"]`).innerText()).match(/^[AB]: (\d+)/)?.[1]);
      assert.equal(await count("b"), (await count("a")) + 1, "staff on shift rises by the one worker added: " + staffRow);
      assert.match(await staff.locator('[data-arm="b"]').innerText(), new RegExp(worker), "the added worker is on shift in B");
      // Money: each arm settles on its own world; both open alike and share the morning's sales, and the window's
      // figures are each arm's own settled sales, here none at the café over the hour in either arm.
      const money = sheet.locator('[data-v33-branch="payments"]');
      assert.doesNotMatch(await money.innerText(), /Not comparable|Not measured/);
      assert.match(await money.getByRole("group", { name: "Sales at Brewed Awakening" }).innerText(), /A: (No sale settled|\d+ sales? · \d+ taken)\nB: (No sale settled|\d+ sales? · \d+ taken)/);
      Object.assign(facts, { pausedTick: paused, headline: await sheet.locator('[data-v33-branch="headline"]').innerText(), history, staffRow,
        cost: await sheet.locator('[data-v33-branch="cost"]').innerText(), payments: await money.innerText() });
      await shoot(page, "result", facts);
      assert.deepEqual(await axeViolations(page, "#inspector"), [], "What if result AA");
      assert.deepEqual(errors, [], "zero console and page errors");
    } finally {
      if (shots) await writeFile(`${shots}/facts.json`, JSON.stringify({ ...facts, errors }, null, 2));
      await page.close();
    }
  });
  test("the moment is the paused clock's acknowledged tick, and the live run holds it while both paths run", { timeout: 600_000 }, async () => {
    const base = validateSociety(registryDocument("society/scene-brewed-awakening"));
    const society = validateSociety({ ...base, liveSession: { ...base.liveSession, startMinute: 12 * 60 + 20 } });
    const { page, errors } = await openScene(browser, site.origin, society);
    const facts: Record<string, unknown> = {};
    try {
      await page.getByRole("button", { name: "Show session activity" }).click();
      await page.getByRole("region", { name: "Session activity" }).getByRole("radiogroup", { name: "Playback speed" }).getByRole("radio").last().click();
      await page.getByRole("button", { name: "Close session panel" }).click();
      await page.getByRole("button", { name: "Play live simulation" }).click();
      await page.locator('[data-v33-tool="find"]').click();
      const find = page.locator(".v33-tool-dock-find");
      await find.getByRole("searchbox").fill("Brewed Awakening");
      await find.locator(".v33-dock-row:not([data-action='follow-agent'])", { hasText: "Brewed Awakening" }).first().click();
      const sheet = page.locator("#inspector");
      await sheet.locator('[data-v33-place-nav="what-if"]').click();
      await page.waitForFunction(() => Number(document.querySelector<HTMLElement>(".live-dock")?.dataset["liveTick"]) >= 20, null, { polling: 100 });
      // While the clock plays there is no moment to branch from.
      await step(page, "measure");
      const start = sheet.locator('[data-v33-branch="start"]');
      facts["whilePlaying"] = { summary: await sheet.locator('[data-v33-branch="summary"]').innerText(), startDisabled: await start.isDisabled() };
      assert.equal(await start.isDisabled(), true, "Start waits for a pause");
      await page.getByRole("button", { name: "Pause live simulation" }).click();
      await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached" });
      const paused = await liveTick(page);
      // The sheet's moment is that very tick once the paused frame is drawn, never one in flight.
      await step(page, "moment");
      await sheet.locator('[data-v33-branch="moment"] b', { hasText: new RegExp("tick " + paused + "$") }).waitFor();
      await step(page, "measure");
      assert.equal(await start.isDisabled(), false);
      await start.click();
      await sheet.locator('[data-v33-branch="headline"]').waitFor({ timeout: 480_000 });
      const live = sheet.locator('[data-v33-branch="live"]');
      Object.assign(facts, { paused, afterRun: await liveTick(page), liveNote: await live.innerText(), coverage: await sheet.locator('[data-v33-branch="coverage"]').innerText() });
      assert.equal(await live.getAttribute("data-live-tick"), String(paused), "the branch started at the paused tick and the run held it");
      assert.equal(await liveTick(page), paused, "the dock still reads the paused tick");
      assert.equal(await sheet.locator('[data-v33-branch="coverage"]').getAttribute("data-complete"), "true");
      assert.deepEqual(errors, [], "zero console and page errors");
    } finally {
      if (shots) await writeFile(`${shots}/pause-facts.json`, JSON.stringify({ ...facts, errors }, null, 2));
      await page.close();
    }
  });

  test("after a reload, a morning closure opens both arms on the run's money and receipt, and sells nothing while shut", { timeout: 600_000 }, async () => {
    const base = validateSociety(registryDocument("society/scene-brewed-awakening"));
    const society = validateSociety({ ...base, civics: base.civics ?? startingCivics(base) });
    const { page, errors } = await openScene(browser, site.origin, society);
    const facts: Record<string, unknown> = {};
    try {
      await fastest(page);
      // Past Gus's 07:11 espresso, then a reload: the run comes back with its receipt and plays on a little.
      facts["beforeReload"] = await playPast(page, 150);
      await page.reload();
      await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 90_000 });
      await fastest(page);
      const paused = await playPast(page, (facts["beforeReload"] as number) + 10);
      await openWhatIf(page);
      const sheet = page.locator("#inspector");
      await sheet.locator('[data-v33-branch="moment"] b', { hasText: new RegExp("tick " + paused + "$") }).waitFor();
      await shoot(page, "step-moment", facts);
      await step(page, "arms");
      await sheet.locator('[data-v33-branch-kind="close"]').click();
      facts["change"] = await sheet.locator('[data-v33-branch="change"]').innerText();
      await shoot(page, "step-arms", facts);
      await step(page, "measure");
      await sheet.getByRole("group", { name: "Compare for" }).getByRole("button", { name: "2 hours" }).click();
      await shoot(page, "step-measure", facts);
      const kept = await savedState(page);
      await sheet.locator('[data-v33-branch="start"]').click();
      await sheet.locator('[data-v33-branch="headline"], [data-v33-branch="refused"]').first().waitFor({ timeout: 480_000 });
      assert.equal(await sheet.locator('[data-v33-branch="refused"]').count(), 0, "the branch stands for the run: " + await sheet.locator('[data-v33-branch="refused"]').allInnerTexts());
      assert.equal(await savedState(page), kept, "branching changes nothing the live run keeps");
      assert.equal(await liveTick(page), paused);
      const money = sheet.locator('[data-v33-branch="payments"]');
      const note = await money.locator(".v33-branch-note").innerText();
      Object.assign(facts, { paused, history: await sheet.locator('[data-v33-branch="history"]').innerText(), payments: await money.innerText() });
      assert.match(await sheet.locator('[data-v33-branch="history"]').innerText(), /^Same history in both arms up to the moment, to the coordinate\. A control run of A matched/);
      assert.match(note, new RegExp("opened on your run's money at tick " + paused + ", session \\d+, with 503 in Brewed Awakening's till and settled the same 1 sale in this session"), "the run's own till and its receipt");
      const sales = await money.getByRole("group", { name: "Sales at Brewed Awakening" }).innerText();
      assert.match(sales, /A: 1 sale · 3 taken\nB: No sale settled/, "Dev's 08:38 espresso sells only while the café is open");
      const instruments = sheet.locator('[data-v33-branch="instruments"]');
      facts["instruments"] = await instruments.innerText();
      assert.equal(await instruments.getAttribute("data-matched"), "true", "both arms observed the same ticks");
      assert.equal(await instruments.getByRole("group", { name: "Spending" }).innerText(), "Spending\nA: 1 sale · 3 spent\nB: No sale (measured)", "the fork's receipt is history, not an arm's sale");
      assert.match(await instruments.getByRole("group", { name: "Spread" }).innerText(), /A: Not measured: no transmission ledger/);
      await shoot(page, "closure", facts);
      assert.deepEqual(errors, [], "zero console and page errors");
    } finally {
      if (shots) await writeFile(`${shots}/closure-facts.json`, JSON.stringify({ ...facts, errors }, null, 2));
      await page.close();
    }
  });
});
