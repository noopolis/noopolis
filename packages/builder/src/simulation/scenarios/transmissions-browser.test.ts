// The Clank & Slop newsroom in Berlin with an evening City TV bulletin and a Building chat message, delivered by the
// world worker inside the simulation. The same run without a schedule is the control: no ledger, the same world.
import { benchmarkTimer } from "../../../scripts/benchmark-driver.ts";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import type { Page } from "playwright-core";
import { test } from "vitest";
import { emptyWorkspace, validateSociety, type Society } from "@noopolis/model";
import { registryDocument } from "../catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist } from "../../../scripts/static-site-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";
import { transmissionLedger, type SimEvent, type Transmission } from "../live/index.ts";

interface Seen { ledger: SimEvent[] | null; published: SimEvent[] | null; events: { id: string; kind: string; actor: string; tick: number }[]; places: Record<string, string>; tick: number; whole: boolean }
declare global { interface Window { __tx: Seen } }

// Every world worker's frames: the newest ledger, each transmission event once, and where each person stood.
function watchWorlds(): void {
  const seen: Seen = { ledger: null, published: null, events: [], places: {}, tick: -1, whole: false };
  window.__tx = seen;
  window.addEventListener("noopolis-live-transmissions", (event) => {
    const { events, provisional } = (event as CustomEvent<{ events: SimEvent[]; provisional?: boolean }>).detail;
    seen.published = events;
    seen.whole = !provisional;
  });
  const Native = window.Worker, ids = new Set<string>();
  window.Worker = class extends Native {
    constructor(url: string | URL, options?: WorkerOptions) {
      super(url, options);
      this.addEventListener("message", ({ data }: MessageEvent) => {
        if (data?.type !== "frame" && data?.type !== "seek-progress") return;
        for (const e of data.events ?? []) if (e.kind.startsWith("transmission.") && !ids.has(e.event_id)) {
          ids.add(e.event_id);
          seen.events.push({ id: e.event_id, kind: e.kind, actor: e.actor, tick: e.payload.tick });
        }
        if (data.type !== "frame") return;
        seen.ledger = data.frame.transmissions ?? null;
        seen.tick = data.frame.tick;
        seen.places = Object.fromEntries((data.frame.agents ?? []).map((a: { id: string; place?: string; from?: string; to?: string }) => [a.id, a.place ?? `${a.from} > ${a.to}`]));
      });
    }
  };
}

const schedule: Transmission[] = [
  { id: "evening-news", channel: "tv", at: "18:10", minutes: 5, text: "At 20:00, clap for the medics from your balcony.", sender: "City newsroom", issued: 555 },
  { id: "stairwell-note", channel: "chat", at: "17:36", building: "home-foreman", text: "Balcony applause at 20:00 tonight.", sender: "Residents' association", issued: 555 },
];
// The same people under another schedule: where each of them stands must not depend on what is sent, or when.
const otherSchedule: Transmission[] = [
  { id: "noon-news", channel: "tv", at: "12:00", minutes: 5, text: "Markets open late today.", sender: "City newsroom", issued: 555 },
];
function newsroom(transmissions?: Transmission[]): Society {
  const town = registryDocument("society/scene-clank-and-slop");
  town.id = transmissions ? "newsroom-scheduled" : "newsroom-control";
  town.liveSession = { ...town.liveSession, ...(transmissions && { transmissions }) } as Society["liveSession"];
  return validateSociety(town);
}

async function runTo(page: Page, time: string): Promise<Seen> {
  await page.getByRole("button", { name: "Show session activity" }).click();
  const activity = page.getByRole("region", { name: "Session activity" });
  await activity.getByRole("button", { name: /^Jump to time, now / }).click();
  const input = activity.getByRole("dialog", { name: "Jump to time" }).getByLabel("Target time");
  await input.fill(time);
  await input.press("Enter");
  await page.waitForFunction((t) => (document.querySelector(".live-dock .live-time")?.textContent?.match(/\d\d:\d\d/)?.[0] ?? "") >= t,
    time, { timeout: 240_000, polling: 200 });
  // The crowd's session may still be catching up: the run is whole once the dock is idle and its events are final.
  await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached", timeout: 240_000 });
  await page.waitForFunction(() => window.__tx.whole && (window.__tx.ledger?.length ?? 0) === window.__tx.published?.length, undefined, { timeout: 60_000 });
  return page.evaluate(() => window.__tx);
}

test("Berlin delivers a scheduled TV bulletin and chat message inside the run, and nothing without a schedule", {
  skip: !driver, timeout: 600_000,
}, async (t) => {
  const site = await serveDist();
  const browser = await launchChrome();
  t.onTestFinished(async () => { await browser.close(); await site.close(); });
  async function play(town: Society): Promise<Seen & { ms: number | undefined }> {
    // Reduced motion opens paused, so the jump leaves both runs standing on the same tick and nothing reads a later one.
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
    const page = await context.newPage();
    await page.addInitScript(watchWorlds);
    const timer = benchmarkTimer();
    await openWithWorkspace(page, `${site.origin}canvas/?project=${town.id}#world`, { ...emptyWorkspace(), active: town.id, societies: [town] });
    await page.waitForFunction(() => document.querySelector(".live-dock .live-time")?.textContent?.match(/\d\d:\d\d/), undefined, { timeout: 120_000 });
    const seen = await runTo(page, "19:30");
    await context.close();
    return { ...seen, ms: timer?.() };
  }
  const scheduled = await play(newsroom(schedule)), control = await play(newsroom()), other = await play(newsroom(otherSchedule));
  const out = process.env["NOOPOLIS_TX_OUT"];
  if (out) await writeFile(out, JSON.stringify({ scheduled, control, other }, null, 1));
  assert.equal(control.ledger, null);
  assert.deepEqual([control.events, control.published], [[], []]);
  assert.ok(scheduled.ledger, "the frame carries the run's transmission events");
  assert.deepEqual(scheduled.published, scheduled.ledger, "the page publishes the frame's events to its panels");
  const [chat, tv] = transmissionLedger(scheduled.ledger);
  assert.deepEqual([chat?.id, tv?.id], ["stairwell-note", "evening-news"]);
  // Issue, due, delivery and receipt are separate records: Foreman, still at his desk at 17:36, reads it where he is.
  const due = 17 * 60 + 36;
  assert.deepEqual([chat?.issued, chat?.minute, chat?.sent, chat?.delivered], [555, due, due, [{ person: "foreman", minute: due, place: "phone" }]]);
  assert.equal(chat?.received.length, 1);
  assert.deepEqual(chat?.received, [{ person: "foreman", minute: due, place: "cs-reporters" }]);
  // The viewers were at home while it aired, never before; Brass, at work until 18:20 and outside the building, gets neither.
  assert.ok(tv!.received.length > 0 && tv!.received.every((r) => r.place.startsWith("home-") && r.minute >= 18 * 60 + 10 && r.minute < 18 * 60 + 15));
  assert.ok(![...tv!.received, ...chat!.received, ...chat!.delivered].some((r) => r.person === "brass"));
  assert.deepEqual(new Set(scheduled.ledger.map((e) => e.event_id)).size, scheduled.ledger.length, "each event once");
  assert.equal(scheduled.tick, other.tick, "both runs stand on the same tick");
  assert.deepEqual(scheduled.places, other.places, "a schedule moves no one");
});
