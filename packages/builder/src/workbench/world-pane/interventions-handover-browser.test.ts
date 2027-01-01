// A bulletin scheduled while the Berlin newsroom plays reaches the world playing at once: no other worker takes the
// run over, with default and with reduced motion, so a jump right after delivers it. The same schedule saved before
// the run opens gives the same events after a jump and when ordinary playback delivers them, and a reset starts the ledger over.
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { beforeAll, describe, onTestFinished, test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { emptyWorkspace, validateSociety, type Society } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import type { SimEvent, Transmission } from "../../simulation/live/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { idleFor, playToTick } from "../../../scripts/time-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";
import { openScene } from "./v33-browser-test-support.ts";
import { interventions, jumpTo, panel, schedule } from "./intervention-browser-test-support.ts";

interface Seen { workers: number; events: SimEvent[] }
declare global { interface Window { __bulletins: Seen } }

// The page's published ledger (what every panel reads) and how many world sessions the page has opened.
function watch(): void {
  const seen: Seen = { workers: 0, events: [] };
  window.__bulletins = seen;
  window.addEventListener("noopolis-live-transmissions", (event) => { seen.events = (event as CustomEvent<{ events: SimEvent[] }>).detail.events; });
  const Native = window.Worker;
  window.Worker = class extends Native {
    constructor(url: string | URL, options?: WorkerOptions) {
      super(url, options);
      if (options?.name === "Noopolis world") {
        const post = this.postMessage.bind(this);
        this.postMessage = ((message: unknown, ...rest: unknown[]) => {
          if (typeof message === "object" && message !== null && (message as { type?: unknown }).type === "open") seen.workers++;
          return (post as (...args: unknown[]) => void)(message, ...rest);
        }) as Worker["postMessage"];
      }
    }
  };
}

const TV = "At 20:00, clap for the medics from your balcony.", CHAT = "Balcony applause at 20:00 tonight.";
const SAVED: Transmission[] = [
  { id: "tv-1840", channel: "tv", at: "18:40", minutes: 5, text: TV, sender: "City newsroom", issued: 555 },
  { id: "chat-1736", channel: "chat", at: "17:36", building: "home-foreman", text: CHAT, sender: "Residents' association", issued: 555 },
];
function newsroom(transmissions?: Transmission[]): Society {
  const town = registryDocument("society/scene-clank-and-slop");
  if (transmissions) town.liveSession = { ...town.liveSession, transmissions } as Society["liveSession"];
  return validateSociety(town);
}
const seen = (page: Page): Promise<Seen> => page.evaluate(() => window.__bulletins);
const tick = (page: Page): Promise<number> => page.evaluate(() => Number(document.querySelector<HTMLElement>(".orbit-pane")?.dataset["liveTick"] ?? -1));
/** Starts the run over. Nothing is due at the start, so the ledger must be empty again. */
async function reset(page: Page): Promise<void> {
  const session = page.getByRole("button", { name: "Reset session", exact: true });
  if (!(await session.isVisible())) await page.getByRole("button", { name: "Show session activity" }).click();
  await session.click();
  await page.getByRole("dialog", { name: "Reset session?" }).getByRole("button", { name: "Reset session" }).click();
  await page.waitForFunction(() => Number(document.querySelector<HTMLElement>(".orbit-pane")?.dataset["liveTick"]) < 200, undefined, { timeout: 60_000 });
  await page.waitForFunction(() => window.__bulletins.events.length === 0, undefined, { timeout: 30_000 })
    .catch(async () => assert.fail("a reset kept " + (await seen(page)).events.length + " bulletin events"));
}
// Each event once, by id and tick: the timeline two runs must share.
const timeline = (events: readonly SimEvent[]): string[] => events.map((e) => e.event_id + "@" + e.payload.tick).sort();
const delivered = (page: Page): Promise<unknown> => page.waitForFunction(() => window.__bulletins.events.some((e) => e.event_id === "transmission:chat-1736:received:foreman")
  && window.__bulletins.events.some((e) => e.kind === "transmission.delivered" && (e.payload.value as { id: string }).id === "tv-1840"), undefined, { timeout: 30_000 });

function checkRun(events: readonly SimEvent[]): void {
  assert.equal(new Set(events.map((e) => e.event_id)).size, events.length, "each event once");
  const due = { "tv-1840": 18 * 60 + 40, "chat-1736": 17 * 60 + 36 } as Record<string, number>;
  for (const e of events) {
    const v = e.payload.value as { id: string; minute: number; basis?: string };
    assert.ok(v.minute >= due[v.id]!, e.event_id + " before it was due");
    if (e.kind === "transmission.received") assert.equal(v.basis, "presence");
  }
  const chat = events.filter((e) => (e.payload.value as { id: string }).id === "chat-1736" && e.kind !== "transmission.origin");
  assert.deepEqual([...new Set(chat.map((e) => e.actor))], ["foreman"], "only the building's resident gets the chat message");
}

describe.skipIf(!driver)("Interventions: a schedule edit while the world plays", () => {
  let browser: Browser;
  let site: StaticSite;
  const runs: Record<string, string[]> = {};
  beforeAll(async () => {
    browser = await launchChrome();
    site = await serveDist();
    return async () => { await browser.close(); await site.close(); };
  });

  for (const motion of ["no-preference", "reduce"] as const) test(`${motion} motion: the world playing takes the schedule in place and delivers it after a jump`, { timeout: 300_000 }, async () => {
    const { page, errors } = await openScene(browser, site.origin, newsroom(), 1440, 900, async (p) => {
      await p.emulateMedia({ reducedMotion: motion });
      await p.addInitScript(watch);
    });
    if (motion === "no-preference") {
      const from = await tick(page);
      await page.waitForFunction((t) => Number(document.querySelector<HTMLElement>(".orbit-pane")?.dataset["liveTick"]) > t, from, { timeout: 30_000 });
    }
    await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached", timeout: 60_000 });
    const workers = (await seen(page)).workers;
    await interventions(page);
    await schedule(page, "x", "broadcast", TV, "18:40");
    await panel(page).getByRole("button", { name: "Back" }).click();
    await schedule(page, "x", "message", CHAT, "17:36");
    await panel(page).getByRole("button", { name: "Close Systems overview" }).click();
    // A take-over would start a worker within moments of the edit: watch for one.
    await idleFor(page, 2_000);
    assert.equal((await seen(page)).workers, workers, "no other world takes the run over");
    await jumpTo(page, "19:30");
    await delivered(page);
    const { events } = await seen(page);
    checkRun(events);
    runs[motion] = timeline(events.filter((e) => e.kind !== "transmission.origin"));
    await reset(page);
    assert.deepEqual(errors, []);
    await page.close();
  });

  test("the schedule saved before the run gives the same events after a jump and after ordinary playback", { timeout: 600_000 }, async () => {
    const { page, errors } = await openScene(browser, site.origin, newsroom(SAVED), 1440, 900, async (p) => {
      await p.addInitScript((id) => localStorage.setItem("noopolis.playback.speed." + id, "300"), newsroom().id);
      await p.addInitScript(watch);
    });
    await jumpTo(page, "19:30");
    await delivered(page);
    const direct = (await seen(page)).events;
    checkRun(direct);
    // The second run starts over on the same page with an empty ledger, so every event below is its own.
    await reset(page);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    // Ordinary playback, tick by tick at 12 a minute, through both deliveries and the bulletin's five minutes on air;
    // the quiet hours between are jumped, so the test takes as many ticks on every machine.
    const pause = page.getByRole("button", { name: "Pause live simulation" });
    if (await pause.isVisible()) await pause.click();
    await page.getByRole("button", { name: "Play live simulation" }).waitFor();
    for (const [from, minutes] of [["17:34", 5], ["18:38", 10]] as const) {
      await jumpTo(page, from);
      await playToTick(page, await tick(page) + minutes * 12, 17);
    }
    await jumpTo(page, "19:30");
    await delivered(page);
    const playback = (await seen(page)).events;
    checkRun(playback);
    const directLine = timeline(direct.filter((e) => e.kind !== "transmission.origin"));
    assert.deepEqual(timeline(playback), timeline(direct), "ordinary playback and a jump write the same events");
    for (const [motion, line] of Object.entries(runs)) assert.deepEqual(line, directLine, motion + ": scheduled while playing matches saved before");
    assert.deepEqual(errors, []);
    await page.close();
    // A jump the moment the clock shows, before the crowd's session is in: the early session without the crowd lands
    // it, and the whole session that catches up takes over close behind instead of waiting days ahead of the clock.
    const early = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    onTestFinished(() => early.close().catch(() => undefined));
    await early.addInitScript(watch);
    const town = newsroom(SAVED);
    await openWithWorkspace(early, `${site.origin}canvas/?project=${town.id}#world`, { ...emptyWorkspace(), active: town.id, societies: [town] });
    await early.waitForFunction(() => document.querySelector(".live-dock .live-time")?.textContent?.match(/\d\d:\d\d/), undefined, { timeout: 120_000 });
    await jumpTo(early, "19:30");
    const want = JSON.stringify(timeline(direct));
    const landed = timeline((await seen(early)).events);
    await early.waitForFunction((line) => JSON.stringify(window.__bulletins.events.map((e) => e.event_id + "@" + e.payload.tick).sort()) === line, want, { timeout: 120_000, polling: 500 })
      .catch(async () => assert.fail("the whole session never took over: " + JSON.stringify(timeline((await seen(early)).events).filter((e) => e.includes("received")))));
    const out = process.env["NOOPOLIS_TX_OUT"];
    if (out) await writeFile(out, JSON.stringify({ direct, playback, scheduledWhilePlaying: runs, earlyLanding: landed }, null, 1));
    await early.close();
  });
});
