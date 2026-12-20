// The editor schedules a City TV bulletin and a Building chat message in the Berlin newsroom through Measure,
// Systems, Interventions (Design-Board v33 broadcast to sentchat), jumps the run past both and finds each in the
// queue, on the residents' phones and in the events history, with matching ids and times. Nothing arrives early,
// the resident outside the building gets no message, and a cancelled item never airs.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { beforeAll, describe, test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { axeViolations, openScene, settle } from "./v33-browser-test-support.ts";

const SIZES = { desktop: [1440, 900], portrait: [834, 1194], landscape: [1194, 834], mobile: [390, 844] } as const;
const shots = process.env["NOOPOLIS_SHOT_DIR"];
const panel = (page: Page) => page.locator(".v33-systems-panel");
const title = (page: Page) => panel(page).locator("header strong").innerText();

async function shot(page: Page, size: string, name: string): Promise<void> {
  if (!shots) return;
  await mkdir(shots, { recursive: true });
  await settle(page);
  await page.screenshot({ path: path.join(shots, `${size}-${name}.png`) });
}
async function interventions(page: Page): Promise<void> {
  await page.locator('[data-v33-tool="measure"]').click();
  await page.locator('[data-measure="systems"]').click();
  await panel(page).locator('[data-sys-card="interventions"]').click();
}
async function schedule(page: Page, size: string, card: "broadcast" | "message", text: string, at: string): Promise<void> {
  await panel(page).locator(`[data-sys-card="${card}"]`).click();
  assert.equal(await title(page), card === "broadcast" ? "TV broadcast" : "Phone message");
  if (card === "message") await panel(page).getByLabel("Building chat", { exact: true }).selectOption("home-foreman");
  await panel(page).getByRole("textbox", { name: card === "broadcast" ? "Bulletin text" : "Message text" }).fill(text);
  await shot(page, size, card);
  await panel(page).getByRole("button", { name: "Choose delivery time" }).click();
  assert.equal(await title(page), card === "broadcast" ? "Broadcast time" : "Message time");
  await panel(page).locator('[data-sys-field="time"] input').fill(at);
  await shot(page, size, card === "broadcast" ? "schedule" : "chattime");
  await panel(page).getByRole("button", { name: card === "broadcast" ? "Schedule broadcast" : "Schedule message" }).click();
  assert.equal(await title(page), card === "broadcast" ? "Scheduled broadcast" : "Scheduled message");
}
const rows = (page: Page) => panel(page).locator("[data-transmission]").evaluateAll((els) =>
  els.map((el) => [el.getAttribute("data-transmission"), el.getAttribute("data-state"), el.querySelector("small")?.textContent]));
async function phone(page: Page, name: string, rows: number): Promise<string[][]> {
  await page.locator('[data-v33-tool="find"]').click();
  const find = page.locator(".v33-tool-dock-find");
  await find.getByLabel("Search people or places").fill(name);
  await find.getByRole("button", { name: new RegExp("^" + name) }).first().click();
  const sheet = page.locator('#inspector[data-v33-sheet="person"]');
  await sheet.getByRole("button", { name: /^Phone/ }).first().click();
  await sheet.getByRole("figure", { name: name + "'s phone screen" }).waitFor();
  const list = sheet.getByRole("list", { name: name + "'s bulletins and messages" });
  if (rows) await list.locator("li").nth(rows - 1).waitFor({ timeout: 15_000 });
  return (await list.count()) ? list.locator("li").evaluateAll((els) => els.map((el) => [el.getAttribute("data-transmission") ?? "", el.querySelector("small")?.textContent ?? ""])) : [];
}

describe.skipIf(!driver)("Interventions: timed TV and phone bulletins", () => {
  let browser: Browser;
  let site: StaticSite;
  beforeAll(async () => {
    browser = await launchChrome();
    site = await serveDist();
    return async () => { await browser.close(); await site.close(); };
  });

  for (const [size, [width, height]] of Object.entries(SIZES)) test(`${size}: schedule, cancel, deliver, read on the phone and in the history`, { timeout: 300_000 }, async () => {
    const newsroom = validateSociety(registryDocument("society/scene-clank-and-slop"));
    const { page, errors } = await openScene(browser, site.origin, newsroom, width, height);
    await interventions(page);
    await schedule(page, size, "broadcast", "At 20:00, clap for the medics from your balcony.", "18:40");
    await shot(page, size, "queued");
    assert.deepEqual(await rows(page), [["tv-1840", "waiting", "tv-1840 · Waiting · due 18:40"]]);
    assert.deepEqual(await axeViolations(page, ".v33-systems-panel"), []);
    // A second bulletin, cancelled before it is due.
    await panel(page).getByRole("button", { name: "Schedule another" }).click();
    await panel(page).getByRole("textbox", { name: "Bulletin text" }).fill("Cancelled before it airs.");
    await panel(page).getByRole("button", { name: "Choose delivery time" }).click();
    await panel(page).locator('[data-sys-field="time"] input').fill("18:50");
    await panel(page).getByRole("button", { name: "Schedule broadcast" }).click();
    await panel(page).getByRole("button", { name: "Cancel tv-1850" }).click();
    assert.deepEqual((await rows(page)).map((r) => r[0]), ["tv-1840"]);
    await panel(page).getByRole("button", { name: "Back" }).click();
    await schedule(page, size, "message", "Balcony applause at 20:00 tonight.", "17:36");
    await shot(page, size, "sentchat");
    assert.deepEqual(await rows(page), [["chat-1736", "waiting", "chat-1736 · Waiting · due 17:36"]]);
    await panel(page).getByRole("button", { name: "Close Systems overview" }).click();

    // Before the due time nothing is delivered.
    assert.deepEqual(await phone(page, "Foreman", 0), []);
    await page.getByRole("button", { name: "Close inspector" }).first().click();
    const activity = page.getByRole("region", { name: "Session activity" });
    if (!(await activity.isVisible())) await page.locator(".live-dock .live-clock").first().click();
    await activity.getByRole("button", { name: /^Jump to time, now / }).click();
    const input = activity.getByRole("dialog", { name: "Jump to time" }).getByLabel("Target time");
    await input.fill("19:30");
    await input.press("Enter");
    await page.waitForFunction(() => (document.querySelector(".live-dock .live-time")?.textContent?.match(/\d\d:\d\d/)?.[0] ?? "") >= "19:30",
      undefined, { timeout: 120_000, polling: 200 });

    // The queue reads the run's ledger: both went out, the cancelled one never did.
    if (await activity.isVisible()) await page.locator(".live-dock .live-clock").first().click();
    await interventions(page);
    await panel(page).locator('[data-sys-card="broadcast"]').click();
    await panel(page).locator('[data-sys-field="scheduled"]').click();
    const [tv] = await rows(page);
    assert.equal(tv?.[0], "tv-1840");
    assert.equal(tv?.[1], "sent");
    assert.match(tv?.[2] ?? "", /^tv-1840 · Sent 18:40 · 13 homes · [1-9]\d* watched$/);
    await panel(page).getByRole("button", { name: "Back" }).click();
    await panel(page).locator('[data-sys-card="message"]').click();
    await panel(page).locator('[data-sys-field="scheduled"]').click();
    assert.deepEqual(await rows(page), [["chat-1736", "sent", "chat-1736 · Sent 17:36 · 1 phones · 1 read"]]);
    await panel(page).getByRole("button", { name: "Close Systems overview" }).click();

    // The member and an ineligible resident, each with the same ids and times.
    const foreman = await phone(page, "Foreman", 2);
    assert.deepEqual(foreman.map((r) => r[0]).sort(), ["chat-1736", "tv-1840"]);
    assert.match(foreman.find((r) => r[0] === "chat-1736")?.[1] ?? "", /^chat-1736 · Delivered 17:36 · Read at .+ 17:3\d$/);
    await shot(page, size, "resident");
    await page.getByRole("button", { name: "Close inspector" }).first().click();
    const brass = await phone(page, "Brass", 1);
    // Brass lives outside Foreman's building: the TV reached his home, the chat message never reached his phone.
    assert.deepEqual(brass.map((r) => r[0]), ["tv-1840"]);
    assert.match(brass[0]?.[1] ?? "", /^tv-1840 · Aired 18:40 · (Watched at Brass flat 18:4\d|Not at home while it aired)$/);
    await page.getByRole("button", { name: "Close inspector" }).first().click();
    // The history shows the same ids and times.
    await page.getByRole("button", { name: "Show events console" }).click();
    const search = page.getByRole("searchbox", { name: "Search events" });
    await search.fill("chat-1736");
    const history = page.locator(".ev-row", { hasText: "chat-1736" });
    await history.filter({ hasText: "received" }).first().waitFor({ timeout: 30_000 });
    const lines = await history.allInnerTexts();
    assert.ok(lines.some((l) => /Foreman · received 17:3\d · chat-1736 · Balcony applause/.test(l)), lines.join("\n"));
    assert.ok(!lines.some((l) => /Brass/.test(l)));
    await shot(page, size, "history");
    assert.deepEqual(errors, []);
    await page.close();
  });
});
