// The Berlin newsroom across midnight, with default and with reduced motion: a City TV bulletin that airs from 23:57
// into the next day and a Building chat message sent at 23:58 are issued and delivered once, the next day's world
// plays on from them and a reset starts the ledger over. An early jump publishes the ledger only as provisional until
// the whole city takes over, and a replayed tick before any bulletin shows none.
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { beforeAll, describe, test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { emptyWorkspace, validateSociety, type Society } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import type { SimEvent, Transmission } from "../../simulation/live/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";
import { openScene } from "./v33-browser-test-support.ts";
import { jumpTo } from "./intervention-browser-test-support.ts";

interface Detail { tick: number; minute?: number; events: SimEvent[]; provisional?: boolean }
declare global { interface Window { __night: { last: Detail | null; history: { ids: string; provisional: boolean }[] } } }

// Every ledger the page publishes, in order: what every panel reads.
function watch(): void {
  const seen: Window["__night"] = { last: null, history: [] };
  window.__night = seen;
  window.addEventListener("noopolis-live-transmissions", (event) => {
    const detail = (event as CustomEvent<Detail>).detail;
    seen.last = detail;
    seen.history.push({ ids: detail.events.map((e) => e.event_id + "@" + e.payload.tick).sort().join(" "), provisional: detail.provisional === true });
  });
}

const TV = "Night bulletin: the bridges close at 00:30.", CHAT = "Night notice: the stairwell lights are out.";
const NIGHT: Transmission[] = [
  { id: "tv-2357", channel: "tv", at: "23:57", minutes: 10, text: TV, sender: "City newsroom", issued: 555 },
  { id: "chat-2358", channel: "chat", at: "23:58", building: "home-foreman", text: CHAT, sender: "Residents' association", issued: 555 },
];
const DAY: Transmission[] = [
  { id: "tv-1840", channel: "tv", at: "18:40", minutes: 5, text: TV, sender: "City newsroom", issued: 555 },
  { id: "chat-1736", channel: "chat", at: "17:36", building: "home-foreman", text: CHAT, sender: "Residents' association", issued: 555 },
];
function newsroom(transmissions: Transmission[]): Society {
  const town = registryDocument("society/scene-clank-and-slop");
  town.liveSession = { ...town.liveSession, transmissions } as Society["liveSession"];
  return validateSociety(town);
}
const last = (page: Page): Promise<Detail | null> => page.evaluate(() => window.__night.last);
const clockShows = (page: Page, pattern: string): Promise<unknown> => page.waitForFunction((p) =>
  new RegExp(p).test(document.querySelector(".live-dock .live-time")?.textContent ?? ""), pattern, { timeout: 240_000, polling: 250 });
const value = (e: SimEvent) => e.payload.value as { id: string; minute: number };

describe.skipIf(!driver)("Interventions across midnight", () => {
  let browser: Browser;
  let site: StaticSite;
  const out: Record<string, unknown> = {};
  beforeAll(async () => {
    browser = await launchChrome();
    site = await serveDist();
    return async () => {
      const file = process.env["NOOPOLIS_TX_OUT"];
      if (file) await writeFile(file, JSON.stringify(out, null, 1));
      await browser.close(); await site.close();
    };
  });

  for (const motion of ["no-preference", "reduce"] as const) test(`${motion} motion: bulletins due before midnight play on into the next day once`, { timeout: 600_000 }, async () => {
    const town = newsroom(NIGHT);
    const { page, errors } = await openScene(browser, site.origin, town, 1440, 900, async (p) => {
      await p.emulateMedia({ reducedMotion: motion });
      await p.addInitScript((id) => localStorage.setItem("noopolis.playback.speed." + id, "300"), town.id);
      await p.addInitScript(watch);
    });
    await jumpTo(page, "23:56");
    const play = page.getByRole("button", { name: "Play live simulation" });
    if (await play.isVisible()) await play.click();
    await clockShows(page, "\\b23:59\\b");
    const before = (await last(page))?.events ?? [];
    await clockShows(page, "\\b00:(1[2-9]|[2-5]\\d)\\b");
    await page.getByRole("button", { name: "Pause live simulation" }).click();
    await page.waitForFunction(() => (window.__night.last?.minute ?? 0) >= 1452, undefined, { timeout: 60_000 });
    const { events, minute } = (await last(page))!;
    assert.equal(new Set(events.map((e) => e.event_id)).size, events.length, "each event once");
    assert.deepEqual(events.filter((e) => e.kind === "transmission.origin").map((e) => value(e).id).sort(), ["chat-2358", "tv-2357"], "each issued once");
    for (const e of before) assert.ok(events.some((x) => x.event_id === e.event_id), e.event_id + " kept past midnight");
    const delivered = events.filter((e) => e.kind === "transmission.delivered");
    assert.equal(new Set(delivered.map((e) => e.event_id)).size, delivered.length);
    assert.ok(delivered.some((e) => value(e).id === "tv-2357") && delivered.some((e) => value(e).id === "chat-2358"));
    for (const e of events) assert.ok(value(e).minute >= (value(e).id === "tv-2357" ? 1437 : 1438), e.event_id + " before it was due");
    for (const e of events.filter((x) => value(x).id === "tv-2357" && x.kind !== "transmission.origin")) assert.ok(value(e).minute < 1447, e.event_id + " after the airing");
    out[motion] = { minute, before: before.length, after: events.length, events: events.map((e) => [e.event_id, e.payload.tick, value(e).minute]) };
    // A reset starts the ledger over: nothing is due at the start, so nothing carries over.
    await page.getByRole("button", { name: "Show session activity" }).click();
    await page.getByRole("button", { name: "Reset session", exact: true }).click();
    await page.getByRole("dialog", { name: "Reset session?" }).getByRole("button", { name: "Reset session" }).click();
    await page.waitForFunction(() => (window.__night.last?.tick ?? 1e9) < 200 && window.__night.last?.events.length === 0, undefined, { timeout: 60_000 })
      .catch(async () => assert.fail("a reset kept " + ((await last(page))?.events.length ?? "no") + " bulletin events"));
    assert.deepEqual(errors, []);
    await page.close();
  });

  test("an early jump's ledger is provisional until the whole city takes over, and a replayed tick before any bulletin shows none", { timeout: 600_000 }, async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.addInitScript(watch);
    const town = newsroom(DAY);
    await openWithWorkspace(page, `${site.origin}canvas/?project=${town.id}#world`, { ...emptyWorkspace(), active: town.id, societies: [town] });
    await page.waitForFunction(() => document.querySelector(".live-dock .live-time")?.textContent?.match(/\d\d:\d\d/), undefined, { timeout: 120_000 });
    await jumpTo(page, "19:30");
    // The whole city's ledger, published as final once it holds a receipt only the whole city writes (Brass at home).
    await page.waitForFunction(() => !window.__night.last?.provisional && !!window.__night.last?.events.some((e) => e.event_id === "transmission:tv-1840:received:brass"),
      undefined, { timeout: 240_000, polling: 500 })
      .catch(async () => assert.fail("never final: " + JSON.stringify((await page.evaluate(() => window.__night.history)).slice(-6).map((h) => [h.ids.split(" ").length, h.provisional]))));
    const final = (await page.evaluate(() => window.__night.history)).at(-1)!.ids;
    const history = await page.evaluate(() => window.__night.history);
    const early = history.filter((h) => h.ids && h.ids !== final);
    for (const h of early) assert.ok(h.provisional, "a ledger short of the whole city went out as final: " + h.ids.split(" ").length + " events");
    // The timeline back at 17:00, before either item: the replayed tick shows no bulletin event, though the run holds 35.
    await jumpTo(page, "17:00").catch(() => undefined);
    await page.waitForFunction(() => (window.__night.last?.minute ?? 1e9) % 1440 < 17 * 60 + 5, undefined, { timeout: 60_000 });
    assert.deepEqual((await last(page))?.events, []);
    out["early"] = { final: final.split(" ").length, provisional: early.map((h) => h.ids ? h.ids.split(" ").length : 0), replayed: await last(page) };
    await page.close();
  });
});
