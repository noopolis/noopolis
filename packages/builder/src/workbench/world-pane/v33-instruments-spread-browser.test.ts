// Spread reads only the run's transmission events. Berlin residents get a TV bulletin and a building chat message; the
// card's residents, addresses and queued counts must equal an independent tally of the raw events the page saw, for
// tracked residents only, in default and reduced motion.
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { beforeAll, describe, test } from "vitest";
import type { Browser } from "playwright-core";
import { validateSociety } from "@noopolis/model";
import { berlinSociety } from "../../simulation/cities/index.ts";
import { buildingChats } from "../../simulation/live/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { openScene } from "./v33-browser-test-support.ts";

const shotDir = process.env["NOOPOLIS_INSTRUMENT_SHOTS"];
interface Raw { events: { kind: string; actor?: string; event_id: string; payload: { value: { id: string; place?: string; audience?: string[] } } }[]; tracked: string[] }

describe.skipIf(!driver)("V33 spread instrument", () => {
  let browser: Browser;
  let site: StaticSite;
  beforeAll(async () => {
    browser = await launchChrome();
    site = await serveDist();
    return async () => { await browser.close(); await site.close(); };
  });

  for (const motion of ["no-preference", "reduce"] as const) test(`TV and chat spread equals the raw events (${motion} motion)`, { timeout: 420_000 }, async () => {
    const town = berlinSociety();
    town.id = "berlin-spread";
    town.people = town.people.slice(0, 6);
    const homes = new Set(town.people.flatMap((p) => p.teamIds));
    town.teams = town.teams.filter((t) => homes.has(t.id));
    for (const t of town.teams) { t.parentId = null; t.leadId = null; delete t.cityDistrict; }
    for (const p of town.people) delete p.trips;
    town.outdoorPlaces = []; town.relations = [];
    delete town.population; delete town.polities; delete town.districts;
    const chat = buildingChats(validateSociety(town))[0];
    assert.ok(chat, "a household can seed a chat");
    town.liveSession = { ...town.liveSession, startMinute: 420, simSecondsPerTick: 300, speed: 3600, transmissions: [
      { id: "tv-1", channel: "tv", at: "07:10", text: "Water works on Linden street", sender: "City newsroom", minutes: 10 },
      { id: "chat-1", channel: "chat", at: "07:20", text: "Bins go out tonight", sender: "Building board", building: chat.building },
    ] };
    const society = validateSociety(town);
    const { page, errors } = await openScene(browser, site.origin, society, 1440, 900, (p) => p.addInitScript(() => {
      const raw = { events: [], tracked: [] } as Raw;
      (window as Window & { __spread?: Raw }).__spread = raw;
      window.addEventListener("noopolis-live-transmissions", (ev) => { if (ev instanceof CustomEvent) raw.events = ev.detail.events; });
      window.addEventListener("noopolis-live-frame", (ev) => { if (ev instanceof CustomEvent) for (const a of ev.detail.agents) if (!raw.tracked.includes(a.id)) raw.tracked.push(a.id); });
    }), motion);
    try {
      await page.getByRole("button", { name: "Show session activity" }).click();
      await page.getByRole("region", { name: "Session activity" }).getByRole("radiogroup", { name: "Playback speed" }).getByRole("radio").last().click();
      await page.getByRole("button", { name: "Close session panel" }).click();
      // With motion allowed the run may already be playing.
      const play = page.getByRole("button", { name: "Play live simulation" });
      if (await play.isVisible()) await play.click();
      await page.waitForFunction(() => Number(document.querySelector<HTMLElement>(".live-dock")?.dataset["liveTick"]) >= 30, undefined, { timeout: 300_000, polling: 200 });
      await page.getByRole("button", { name: "Pause live simulation" }).click();
      const dock = page.locator(".v33-tool-dock-measure");
      await page.locator('[data-v33-tool="measure"]').click();
      await dock.waitFor({ state: "visible" });
      await dock.locator('[data-measure="add"]').click();
      await dock.locator('[data-instrument="spread"][data-scope="city"]').first().click();
      await dock.locator('[data-measure="install"], [data-measure="save"]').click();
      await dock.locator('.v33-meas-card[data-instrument="spread"]').first().click();
      const raw = await page.evaluate(() => (window as Window & { __spread?: Raw }).__spread!);
      const tracked = new Set(raw.tracked);
      assert.ok(raw.events.length > 0, "the run wrote transmission events");
      for (const id of ["tv-1", "chat-1"]) {
        const origin = raw.events.find((e) => e.kind === "transmission.origin" && e.payload.value.id === id);
        assert.ok(origin, id + " origin");
        const audience = (origin.payload.value.audience ?? []).filter((p) => tracked.has(p));
        const got = raw.events.filter((e) => e.kind === "transmission.received" && e.payload.value.id === id && audience.includes(e.actor ?? ""));
        const people = new Set(got.map((e) => e.actor)), addresses = new Set(got.map((e) => e.payload.value.place));
        const queued = new Set(raw.events.filter((e) => e.kind === "transmission.delivered" && e.payload.value.id === id && audience.includes(e.actor ?? "") && !people.has(e.actor)).map((e) => e.actor));
        const row = await page.locator(`.v33-spread-row[data-bulletin="${id}"] .v33-spread-counts`).innerText();
        const n = (re: RegExp): number => Number(re.exec(row)?.[1]);
        assert.equal(n(/(\d+) of \d+ tracked with a receipt/), people.size, `${id} residents with a receipt: ${row}`);
        assert.equal(n(/of (\d+) tracked/), audience.length, `${id} tracked denominator`);
        assert.equal(n(/(\d+) address/), addresses.size, `${id} addresses apart from residents`);
        assert.equal(n(/(\d+) (?:aired, not home|queued)/), queued.size, `${id} queued are not counted as exposed`);
      }
      assert.doesNotMatch(await page.locator(".v33-spread-list").innerText(), /\d\.\d{3,}|\d:\d{2}\.\d/, "times read as clock times, never raw minutes");
      assert.equal(await page.locator(".v33-spread-row").count(), 2, "only what was sent appears");
      for (const [name, width, height] of [["desktop", 1440, 900], ["portrait", 834, 1194], ["landscape", 1194, 834], ["mobile", 390, 844]] as const) {
        await page.setViewportSize({ width, height });
        const row = page.locator('.v33-spread-row[data-bulletin="tv-1"]');
        await row.scrollIntoViewIfNeeded();
        const box = await row.boundingBox();
        assert.ok(box && box.x >= 0 && box.x + box.width <= width + 1, `${name}: the Spread row fits the width ${JSON.stringify(box)}`);
        if (shotDir) await page.screenshot({ path: `${shotDir}/spread-${motion}-${name}.png` });
      }
      if (shotDir) { await page.screenshot({ path: `${shotDir}/spread-${motion}.png` }); await writeFile(`${shotDir}/spread-${motion}.json`, JSON.stringify(raw.events.map((e) => [e.kind, e.actor, e.payload.value]), null, 1)); }
      assert.deepEqual(errors, []);
    } finally {
      await page.close();
    }
  });
});
