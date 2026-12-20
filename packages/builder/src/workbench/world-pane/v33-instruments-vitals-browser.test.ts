// Mood and Health read the vitals the live frames carry. A researcher reads the whole city, a shop owner compares two
// places; every panel value must equal an independent tally of the raw frame notes: people counted once, the place, the
// 24 hour window and its denominator. A tally that also counts a lone person must disagree (negative control:
// NOOPOLIS_NEGATIVE_CONTROL=1 makes this test fail).
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { beforeAll, describe, test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { openScene } from "./v33-browser-test-support.ts";

const shotDir = process.env["NOOPOLIS_INSTRUMENT_SHOTS"];
const MIN = process.env["NOOPOLIS_NEGATIVE_CONTROL"] ? 1 : 2;
interface Group { n: number; mood: number; energy: number; low: Record<number, number> }
interface Raw { tick: number; tickMinutes: number | undefined; last: Record<string, Group>; ticks: { tick: number; place: string; n: number; mood: number }[]; lowPeople: Record<string, Record<number, string[]>>; sampled: Record<string, string[]>; frames: number }

describe.skipIf(!driver)("V33 vitals instruments", () => {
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

  const raw = (page: Page): Promise<Raw> => page.evaluate(() => (window as Window & { __raw?: Raw }).__raw!);

  test("a researcher and a shop owner read real mood and health that equal the raw frames", { timeout: 600_000 }, async () => {
    const base = validateSociety(registryDocument(process.env["NOOPOLIS_VITALS_SOCIETY"] ?? "society/scene-brewed-awakening"));
    const society = process.env["NOOPOLIS_VITALS_START"] ? validateSociety({ ...base, liveSession: { ...base.liveSession, startMinute: Number(process.env["NOOPOLIS_VITALS_START"]) } }) : base;
    const places = society.teams.filter((team) => team.id !== society.rootGroupId).map((team) => team.id);
    const started = Date.now();
    // The tally listens from the document's first script, so it sees every frame the panel's own store sees.
    const { page, errors } = await openScene(browser, site.origin, society, 1440, 900, (p) => p.addInitScript(([ids, min]) => {
        const known = new Set<string>(ids as string[]);
        const r: Raw = { tick: -1, tickMinutes: undefined, last: {}, ticks: [], lowPeople: {}, sampled: {}, frames: 0 };
        (window as Window & { __raw?: unknown }).__raw = r;
        window.addEventListener("noopolis-live-frame", (event) => {
          if (!(event instanceof CustomEvent)) return;
          const d = event.detail;
          const tick: number = d.tick;
          if (tick < r.tick) { r.ticks = []; r.lowPeople = {}; r.sampled = {}; r.tick = -1; }
          r.frames++;
          r.tickMinutes = d.tickMinutes;
          const groups: Record<string, Group & { ids: string[] }> = {};
          for (const a of d.agents) {
            const v = d.vitals?.[a.id];
            if (!v || !a.place || !known.has(a.place)) continue;
            const g = groups[a.place] ?? { n: 0, mood: 0, energy: 0, low: { 30: 0, 44: 0, 60: 0 }, ids: [] };
            g.n++; g.mood += v.mood; g.energy += v.energy; g.ids.push(a.id);
            for (const t of [30, 44, 60]) if (v.energy <= t) g.low[t]! += 1;
            groups[a.place] = g;
          }
          r.ticks = r.ticks.filter((x) => !(x.tick === tick));
          r.last = {};
          for (const [place, g] of Object.entries(groups)) {
            r.last[place] = { n: g.n, mood: g.mood, energy: g.energy, low: g.low };
            if (g.n < (min as number)) continue;
            r.ticks.push({ tick, place, n: g.n, mood: g.mood });
            const lp = (r.lowPeople[place] ??= { 30: [], 44: [], 60: [] });
            for (const a of d.agents) {
              const v = d.vitals?.[a.id];
              if (!v || a.place !== place) continue;
              (r.sampled[place] ??= []).push(a.id);
              for (const t of [30, 44, 60]) if (v.energy <= t) lp[t]!.push(a.id);
            }
          }
          if (tick !== r.tick) r.tick = tick;
        });
    }, [places, MIN] as const));
    try {
      await page.getByRole("button", { name: "Show session activity" }).click();
      await page.getByRole("region", { name: "Session activity" }).getByRole("radiogroup", { name: "Playback speed" }).getByRole("radio", { name: /^60×/ }).click();
      await page.getByRole("button", { name: "Close session panel" }).click();
      await page.getByRole("button", { name: "Play live simulation" }).click();
      const from = Number(await page.locator(".live-dock").getAttribute("data-live-tick"));
      await page.waitForFunction((n) => Number(document.querySelector<HTMLElement>(".live-dock")?.dataset["liveTick"]) >= n, from + Number(process.env["NOOPOLIS_BUSY_TICKS"] ?? 240), { timeout: 560_000, polling: 100 });
      await page.getByRole("button", { name: "Pause live simulation" }).click();
      const tally = await raw(page);
      const ms = Date.now() - started;
      assert.ok(tally.tickMinutes && tally.tickMinutes > 0, "the frame note carries the tick length");
      const uniq = (lists: string[][]): number => new Set(lists.flat()).size;
      const eligible = Object.entries(tally.last).filter(([, g]) => g.n >= MIN);
      assert.ok(eligible.length > 0, "a group of two or more stood in a place at the end: " + JSON.stringify(tally.last));
      const people = eligible.reduce((n, [, g]) => n + g.n, 0);
      const THRESHOLD = 60;
      const expected = {
        moodNow: Math.round(eligible.reduce((n, [, g]) => n + g.mood, 0) / people),
        lowNow: eligible.reduce((n, [, g]) => n + g.low[THRESHOLD]!, 0),
        of: people,
        distinctLow: uniq(Object.values(tally.lowPeople).map((p) => p[THRESHOLD]!)),
        sampled: uniq(Object.values(tally.sampled)),
        windowSamples: tally.ticks.reduce((n, x) => n + x.n, 0),
        windowMood: Math.round(tally.ticks.reduce((n, x) => n + x.mood, 0) / tally.ticks.reduce((n, x) => n + x.n, 0)),
      };
      if (shotDir) await writeFile(`${shotDir}/vitals-raw.json`, JSON.stringify({ ticks: tally.tick, frames: tally.frames, ms, tickMinutes: tally.tickMinutes, expected, last: tally.last }, null, 1));
      assert.ok(tally.ticks.length * (tally.tickMinutes ?? 1) < 24 * 60, "the run is inside one 24 hour window, so the window is every reading");

      const dock = page.locator(".v33-tool-dock-measure");
      await page.locator('[data-v33-tool="measure"]').click();
      await dock.waitFor({ state: "visible" });
      const install = async (kind: string, threshold?: number): Promise<void> => {
        await dock.locator('[data-measure="add"]').click();
        await dock.locator(`[data-instrument="${kind}"][data-scope="city"]`).first().click();
        if (threshold) await dock.getByRole("group", { name: "Energy threshold" }).getByRole("button", { name: String(threshold), exact: true }).click();
        await dock.locator('[data-measure="install"], [data-measure="save"]').click();
        await dock.locator(`.v33-meas-card[data-instrument="${kind}"]`).first().waitFor();
      };
      const num = (text: string, re: RegExp): number => {
        const m = re.exec(text);
        assert.ok(m, `${re} in ${text}`);
        return Number(m[1]);
      };
      // Researcher: the whole city.
      await install("mood");
      await install("health", THRESHOLD);
      const mood = await dock.locator('.v33-meas-card[data-instrument="mood"][data-place="scope:city"]').innerText();
      assert.equal(num(mood, /^[\s\S]*?(\d+)\s*mood/), expected.moodNow, "city mood now equals the people-weighted raw average");
      assert.equal(num(mood, /24 h average (\d+)/), expected.windowMood, "the 24 h average equals the raw window average");
      assert.equal(num(mood, /over (\d+) person readings/), expected.windowSamples, "its denominator is the raw person readings");
      assert.equal(num(mood, /(\d+) (?:people|person)(?! readings)/), expected.sampled, "distinct people behind it");
      const health = await dock.locator('.v33-meas-card[data-instrument="health"][data-place="scope:city"]').innerText();
      assert.equal(num(health, /(\d+) of \d+ at or below/), expected.lowNow, "people at or below the threshold now");
      assert.equal(num(health, /\d+ of (\d+) at or below/), expected.of, "the denominator is the people there");
      assert.match(health, new RegExp(`at or below ${THRESHOLD} energy`));
      assert.equal(num(health, /(\d+) (?:person|people) so far/), expected.distinctLow, "each worn down person counts once");

      // Shop owner: the busiest place, then a second to compare.
      const [top, second] = Object.entries(tally.last).filter(([, g]) => g.n >= MIN).sort((a, b) => b[1].n - a[1].n);
      assert.ok(top, "a place had a group");
      await dock.locator('.v33-meas-card[data-instrument="mood"]').first().click();
      await dock.getByLabel("Where to measure").selectOption(top[0]);
      if (second) await dock.locator(".v33-meas-field select").selectOption(second[0]);
      await dock.locator('[data-measure="save"]').click();
      const cards = dock.locator('.v33-meas-card[data-instrument="mood"]');
      assert.equal(await cards.count(), second ? 2 : 1);
      for (const [i, [id, g]] of [top, second].flatMap((x) => (x ? [x] : [])).entries()) {
        assert.equal(num(await cards.nth(i).innerText(), /(\d+)\s*mood/), Math.round(g.mood / g.n), `place ${id} equals the raw average`);
      }
      // Missing is not zero: a place with fewer than two people reads no mood, in words.
      const lone = Object.entries(tally.last).find(([, g]) => g.n < 2)?.[0];
      if (lone) {
        await cards.first().click();
        await dock.getByLabel("Where to measure").selectOption(lone);
        await dock.locator('[data-measure="save"]').click();
        assert.match(await cards.first().innerText(), /Shown for 2 or more people|Nobody there now/);
        assert.doesNotMatch(await cards.first().innerText(), /\b0\s*mood/);
      }
      // Saved settings are kept per project and survive a reload.
      await page.reload();
      await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 120_000 });
      await page.locator('[data-v33-tool="measure"]').click();
      await dock.waitFor({ state: "visible" });
      assert.ok(await dock.locator('.v33-meas-card[data-instrument="mood"]').count() > 0 && await dock.locator('.v33-meas-card[data-instrument="health"]').count() > 0, "installed instruments come back");
      const saved = await page.evaluate((id) => localStorage.getItem(`noopolis:instruments:${id}`), society.id);
      assert.ok(saved && JSON.parse(saved).threshold === THRESHOLD, "the threshold is saved with the project's instruments");
      // Privacy: no panel or saved setting names a person or holds one person's own numbers.
      const shown = (await dock.innerText()) + saved;
      for (const name of society.people.map((p) => p.name).filter(Boolean)) assert.ok(!shown.includes(name), `${name} is not shown by an instrument`);
      if (shotDir) await page.screenshot({ path: `${shotDir}/vitals-desktop.png` });
      assert.deepEqual(errors.filter((e) => !/WebGL|GPU|net::ERR/.test(e)), [], "no page errors");
      if (shotDir) await writeFile(`${shotDir}/vitals-cost.json`, JSON.stringify({ ticks: tally.tick, frames: tally.frames, wallMs: ms }, null, 1));
    } finally {
      await page.close();
    }
  });
});
