// Verifies the V33 Measure instruments: Queue and Visits read real live frames (never invented), the library lists
// what can and cannot be measured, settings save, the old Measure entries stay reachable, and WCAG 2.2 AA holds.
import assert from "node:assert/strict";
import { beforeAll, describe, test } from "vitest";
import type { Browser } from "playwright-core";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { scopesOf } from "./instrument-scopes.ts";
import { axeViolations, openScene } from "./v33-browser-test-support.ts";

const shotDir = process.env["NOOPOLIS_INSTRUMENT_SHOTS"];
const shot = async (page: import("playwright-core").Page, name: string): Promise<void> => {
  if (shotDir) await page.screenshot({ path: `${shotDir}/${name}.png` });
};

describe.skipIf(!driver)("V33 Measure instruments", () => {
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

  test("Queue and Visits read the live world, the library and settings work", { timeout: 300_000 }, async () => {
    const amsterdam = validateSociety(registryDocument("society/amsterdam"));
    const { page, errors } = await openScene(browser, site.origin, amsterdam);
    try {
      await page.evaluate(() => {
        const w = window as Window & { __placeIds?: Set<string> };
        w.__placeIds = new Set();
        window.addEventListener("noopolis-live-frame", (event) => {
          if (!(event instanceof CustomEvent)) return;
          for (const agent of event.detail.agents) if (agent.place) w.__placeIds?.add(agent.place);
        });
      });
      const dock = page.locator(".v33-tool-dock-measure");
      await page.locator('[data-v33-tool="measure"]').click();
      await dock.waitFor({ state: "visible" });
      // Before the world plays nothing has been counted: no readings yet, or a measured zero, never a made-up number.
      await dock.locator('[data-instrument="queue"]').first().waitFor();
      assert.match(await dock.locator('[data-instrument="queue"]').first().innerText(), /No readings yet|\b0\s*waiting/);
      assert.match(await dock.locator('[data-instrument="visits"]').first().innerText(), /No readings yet|\b0\s*visits/);
      for (const label of ["Live trends", "Timeline tracks", "Events console", "Session activity"])
        if (label !== "Live trends") await dock.getByText(label, { exact: true }).waitFor();
      await page.keyboard.press("Escape");

      await page.getByRole("button", { name: "Show session activity" }).click();
      await page.getByRole("region", { name: "Session activity" }).getByRole("radiogroup", { name: "Playback speed" }).getByRole("radio", { name: /^60×/ }).click();
      await page.getByRole("button", { name: "Close session panel" }).click();
      await page.getByRole("button", { name: "Play live simulation" }).click();
      await page.waitForFunction((n) => Number(document.querySelector<HTMLElement>(".live-dock")?.dataset["liveTick"]) >= n, Number(process.env["NOOPOLIS_INSTRUMENT_TICK"] ?? 40), { timeout: 280_000, polling: 100 });
      await page.getByRole("button", { name: "Pause live simulation" }).click();
      const placeIds = await page.evaluate(() => [...((window as Window & { __placeIds?: Set<string> }).__placeIds ?? [])]);
      const teams = new Set(amsterdam.teams.map((team) => team.id));
      assert.ok(placeIds.length > 0, "live frames name places");
      assert.ok(placeIds.some((id) => teams.has(id)), "live place ids are the design's place ids: " + placeIds.slice(0, 5).join(","));

      await page.locator('[data-v33-tool="measure"]').click();
      await dock.waitFor({ state: "visible" });
      if (shotDir) await (await import("node:fs/promises")).writeFile(`${shotDir}/readings.txt`, await dock.innerText());
      const queueText = await dock.locator('[data-instrument="queue"]').first().innerText();
      const visitsText = await dock.locator('[data-instrument="visits"]').first().innerText();
      assert.match(queueText, /\d+\s*waiting/, queueText);
      assert.match(visitsText, /\d+\s*visits?/, visitsText);
      await shot(page, "measure");
      assert.equal(await dock.locator("svg.v33-spark path").count() > 0, true, "a measured line is drawn");
      assert.deepEqual(await axeViolations(page, ".v33-tool-dock-measure"), []);

      // Library: installed ones say so, the rest are listed as unavailable rather than faked.
      await dock.locator('[data-measure="add"]').click();
      await dock.getByText("Instrument library").waitFor();
      await shot(page, "library");
      assert.equal(await dock.locator('.v33-meas-tile[data-installed="true"]').count(), 2);
      assert.ok(await dock.locator('.v33-meas-tile.is-unavailable[aria-disabled="true"]').count() >= 6);
      assert.deepEqual(await axeViolations(page, ".v33-tool-dock-measure"), []);

      // Settings: sampling is chosen, saved and kept for the project.
      await dock.getByRole("button", { name: "Back to Measure" }).click();
      await dock.locator('[data-instrument="queue"]').first().click();
      await dock.getByText("Instrument settings").waitFor();
      await dock.getByRole("button", { name: /^Every tick · 60$/ }).click();
      await shot(page, "settings");
      await dock.locator('[data-measure="save"]').click();
      await dock.locator('[data-instrument="queue"]').first().getByText("Every tick", { exact: true }).waitFor();
      const saved = await page.evaluate((id) => localStorage.getItem(`noopolis:instruments:${id}`), amsterdam.id);
      assert.match(saved ?? "", /"queue":1/);
      // The Systems Instruments entry reaches the library through the open-measure event, from a closed dock too.
      await page.keyboard.press("Escape");
      await dock.waitFor({ state: "detached" });
      await page.evaluate(() => window.dispatchEvent(new CustomEvent("noopolis:open-measure", { detail: { view: "library" } })));
      await dock.getByText("Instrument library").waitFor();
      assert.deepEqual(errors, []);
    } finally {
      await page.close();
    }
  });

  test("at 11:10 Queue and Visits match an independent tally of the raw frames, two places compare, install works", { timeout: 600_000 }, async () => {
    // The design's own session start is 11:10, so no unmeasured jump comes before the counted ticks.
    const base = validateSociety(registryDocument("society/amsterdam"));
    const amsterdam = validateSociety({ ...base, liveSession: { ...base.liveSession, startMinute: 11 * 60 + 10 } });
    const { page, errors } = await openScene(browser, site.origin, amsterdam);
    try {
      // An independent tally from the raw frame notes: one arrival per person and tick, never from the panel's own code.
      await page.evaluate((teamIds) => {
        const places = new Set<string>(teamIds);
        interface Tally { visits: Set<string>; maxWait: number; last: Map<string, string | undefined>; prevTick: number }
        const t: Tally & { byPlace: Map<string, { visits: number; maxWait: number }> } = { visits: new Set(), maxWait: 0, last: new Map(), prevTick: -1, byPlace: new Map() };
        (window as Window & { __tally?: unknown }).__tally = t;
        window.addEventListener("noopolis-live-frame", (event) => {
          if (!(event instanceof CustomEvent)) return;
          const tick: number = event.detail.tick;
          const counting = t.prevTick >= 0 && tick === t.prevTick + 1;
          if (tick < t.prevTick) { t.byPlace.clear(); t.last.clear(); t.prevTick = -1; return; }
          const waiting = new Map<string, number>();
          for (const a of event.detail.agents) {
            if (a.waiting && a.to && places.has(a.to)) waiting.set(a.to, (waiting.get(a.to) ?? 0) + 1);
            if (counting && a.place && places.has(a.place) && t.last.get(a.id) !== a.place) {
              const key = `${a.id}|${a.place}|${tick}`;
              if (!t.visits.has(key)) { t.visits.add(key); const e = t.byPlace.get(a.place) ?? { visits: 0, maxWait: 0 }; e.visits++; t.byPlace.set(a.place, e); }
            }
            t.last.set(a.id, a.place);
          }
          for (const [place, n] of waiting) { const e = t.byPlace.get(place) ?? { visits: 0, maxWait: 0 }; e.maxWait = Math.max(e.maxWait, n); t.byPlace.set(place, e); }
          if (tick !== t.prevTick) t.prevTick = tick;
        });
      }, amsterdam.teams.filter((team) => team.id !== amsterdam.rootGroupId).map((team) => team.id));
      await page.getByRole("button", { name: "Show session activity" }).click();
      assert.match(await page.locator(".live-dock .live-time").innerText(), /11:10/);
      await page.getByRole("region", { name: "Session activity" }).getByRole("radiogroup", { name: "Playback speed" }).getByRole("radio", { name: /^60×/ }).click();
      await page.getByRole("button", { name: "Close session panel" }).click();
      await page.getByRole("button", { name: "Play live simulation" }).click();
      const from = Number(await page.locator(".live-dock").getAttribute("data-live-tick"));
      await page.waitForFunction((n) => Number(document.querySelector<HTMLElement>(".live-dock")?.dataset["liveTick"]) >= n, from + Number(process.env["NOOPOLIS_BUSY_TICKS"] ?? 480), { timeout: 280_000, polling: 100 });
      await page.getByRole("button", { name: "Pause live simulation" }).click();
      const busiest = await page.evaluate(() => {
        const t = (window as Window & { __tally?: { byPlace: Map<string, { visits: number; maxWait: number }> } }).__tally!;
        return [...t.byPlace.entries()].sort((a, b) => b[1].visits - a[1].visits).slice(0, 2).map(([id, v]) => ({ id, ...v }));
      });
      assert.ok(busiest[0] && busiest[0].visits > 0, "a busy place exists at 11:10: " + JSON.stringify(busiest));
      const dock = page.locator(".v33-tool-dock-measure");
      await page.locator('[data-v33-tool="measure"]').click();
      await dock.waitFor({ state: "visible" });
      // Install form: choose the busiest place and the second busiest to compare.
      await dock.locator('[data-instrument="visits"]').first().click();
      await dock.getByLabel("Where to measure").selectOption(busiest[0].id);
      if (busiest[1]) await dock.locator(".v33-meas-field select").selectOption(busiest[1].id);
      await dock.locator('[data-measure="save"]').click();
      const cards = dock.locator('[data-instrument="visits"]');
      assert.equal(await cards.count(), busiest[1] ? 2 : 1);
      for (const [i, expected] of busiest.entries()) {
        const text = await cards.nth(i).innerText();
        const m = /(\d+)\s*visits/.exec(text);
        assert.ok(m, text);
        assert.equal(Number(m[1]), expected.visits, `panel equals the raw tally at ${expected.id}`);
      }
      // Queue: the place where someone waited at the door, with its peak equal to the tally of the raw frames.
      const queuePlace = await page.evaluate(() => {
        const t = (window as Window & { __tally?: { byPlace: Map<string, { visits: number; maxWait: number }> } }).__tally!;
        return [...t.byPlace.entries()].sort((a, b) => b[1].maxWait - a[1].maxWait)[0] ?? null;
      });
      assert.ok(queuePlace && queuePlace[1].maxWait > 0, "someone waited at a door: " + JSON.stringify(queuePlace));
      await dock.locator('[data-instrument="queue"]').first().click();
      await dock.getByLabel("Where to measure").selectOption(queuePlace[0]);
      await dock.locator('[data-measure="save"]').click();
      assert.equal(Number(await dock.locator('[data-instrument="queue"] [data-peak]').first().getAttribute("data-peak")), queuePlace[1].maxWait);
      // City total from existing data only: the sum of every place's visits equals the raw tally across the city.
      const cityVisits = await page.evaluate(() => {
        const t = (window as Window & { __tally?: { byPlace: Map<string, { visits: number }> } }).__tally!;
        return [...t.byPlace.values()].reduce((n, e) => n + e.visits, 0);
      });
      await dock.locator('[data-measure="add"]').click();
      await dock.locator('.v33-meas-tile[data-instrument="visits"][data-scope="city"]').click();
      await dock.locator('[data-measure="save"]').click();
      const cityCard = dock.locator('[data-instrument="visits"][data-place="scope:city"]');
      assert.equal(Number(/(\d+)\s*visits/.exec(await cityCard.innerText())?.[1]), cityVisits);
      assert.ok(cityVisits >= busiest[0].visits + (busiest[1]?.visits ?? 0));
      // District total: the named district "centrum" (Centrum & Dam, three places) must hold recorded visits, a separate place
      // outside it must also have activity, and the panel must equal the raw tally inside the district and exclude the outside.
      const district = scopesOf(amsterdam).find((sc) => sc.value === "district:centrum");
      assert.ok(district && district.kind === "district" && district.ids.length >= 2, "Amsterdam names a district of two or more places");
      const raw = await page.evaluate((ids) => {
        const t = (window as Window & { __tally?: { byPlace: Map<string, { visits: number }> } }).__tally!;
        const inside = ids.reduce((n, id) => n + (t.byPlace.get(id)?.visits ?? 0), 0);
        const outside = [...t.byPlace.entries()].filter(([id]) => !ids.includes(id)).map(([id, e]) => ({ id, visits: e.visits })).filter((e) => e.visits > 0);
        return { inside, outside };
      }, district.ids);
      assert.ok(raw.inside > 0, "the district has recorded visits: " + JSON.stringify(raw));
      assert.ok(raw.outside.length > 0, "a place outside the district has activity: " + JSON.stringify(raw));
      const outsideVisits = raw.outside.reduce((n, e) => n + e.visits, 0);
      await dock.locator('[data-instrument="visits"]').first().click();
      await dock.getByLabel("Where to measure").selectOption(district.value);
      await dock.locator('[data-measure="save"]').click();
      const districtCard = dock.locator(`[data-instrument="visits"][data-place="${district.value}"]`);
      const shown = Number(/(\d+)\s*visits/.exec(await districtCard.innerText())?.[1]);
      // NOOPOLIS_NEGATIVE_CONTROL=1 expects the wrong answer (outside visits added) and must fail.
      const expected = raw.inside + (process.env["NOOPOLIS_NEGATIVE_CONTROL"] ? outsideVisits : 0);
      assert.equal(shown, expected, `district total ${shown} vs raw inside ${raw.inside} (outside ${outsideVisits})`);
      assert.notEqual(shown, raw.inside + outsideVisits, "the outside visits are excluded");
      if (shotDir) await (await import("node:fs/promises")).writeFile(`${shotDir}/district.json`, JSON.stringify({ district: district.value, places: district.ids, panel: shown, rawInside: raw.inside, outside: raw.outside }, null, 1));
      const note = await dock.locator(".v33-meas-note").innerText();
      assert.match(note, /Counted since/);
      assert.match(note, /Counted since 11:1\d/);
      if (shotDir) { await shot(page, "busy-1110"); await (await import("node:fs/promises")).writeFile(`${shotDir}/busy.json`, JSON.stringify({ busiest, panel: await dock.innerText() }, null, 1)); }
      assert.deepEqual(await axeViolations(page, ".v33-tool-dock-measure"), []);
      assert.deepEqual(errors, []);
    } finally {
      await page.close();
    }
  });

  test("Systems reaches the instrument library from a closed dock", { timeout: 240_000 }, async () => {
    const amsterdam = validateSociety(registryDocument("society/amsterdam"));
    const { page, errors } = await openScene(browser, site.origin, amsterdam);
    try {
      assert.equal(await page.locator(".v33-tool-dock-measure").count(), 0, "the dock starts closed");
      await page.locator('[data-v33-tool="measure"]').click();
      await page.locator('.v33-tool-dock-measure [data-measure="systems"]').click();
      await page.getByRole("region", { name: "Systems overview" }).waitFor();
      await page.locator('[data-sys-card="instruments"]').click();
      await page.locator(".v33-tool-dock-measure").getByText("Instrument library").waitFor();
      assert.equal(await page.getByRole("region", { name: "Systems overview" }).count(), 0);
      assert.deepEqual(errors, []);
    } finally {
      await page.close();
    }
  });
});
