// Browser helpers the bulletin tests share: open Interventions from the editor, schedule an item, read the queue and
// a resident's phone, and jump the run.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import type { Page } from "playwright-core";
import { settle } from "./v33-browser-test-support.ts";

const shots = process.env["NOOPOLIS_SHOT_DIR"];
export const panel = (page: Page) => page.locator(".v33-systems-panel");
export const title = (page: Page) => panel(page).locator("header strong").innerText();

export async function shot(page: Page, size: string, name: string): Promise<void> {
  if (!shots) return;
  await mkdir(shots, { recursive: true });
  await settle(page);
  await page.screenshot({ path: path.join(shots, `${size}-${name}.png`) });
}
export async function interventions(page: Page): Promise<void> {
  await page.locator('[data-v33-tool="measure"]').click();
  await page.locator('[data-measure="systems"]').click();
  await panel(page).locator('[data-sys-card="interventions"]').click();
}
export async function schedule(page: Page, size: string, card: "broadcast" | "message", text: string, at: string): Promise<void> {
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
export const rows = (page: Page) => panel(page).locator("[data-transmission]").evaluateAll((els) =>
  els.map((el) => [el.getAttribute("data-transmission"), el.getAttribute("data-state"), el.querySelector("small")?.textContent]));
export async function phone(page: Page, name: string, rows: number): Promise<string[][]> {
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
export async function jumpTo(page: Page, at: string): Promise<void> {
  const activity = page.getByRole("region", { name: "Session activity" });
  if (!(await activity.isVisible())) await page.locator(".live-dock .live-clock").first().click();
  await activity.getByRole("button", { name: /^Jump to time, now / }).click();
  const input = activity.getByRole("dialog", { name: "Jump to time" }).getByLabel("Target time");
  await input.fill(at);
  await input.press("Enter");
  // The dock stays busy while it plays on, so wait on the clock it shows.
  await page.waitForFunction((t) => (document.querySelector(".live-dock .live-time")?.textContent?.match(/\d\d:\d\d/)?.[0] ?? "") >= t,
    at, { timeout: 120_000, polling: 200 });
  if (await activity.isVisible()) await page.locator(".live-dock .live-clock").first().click();
}
