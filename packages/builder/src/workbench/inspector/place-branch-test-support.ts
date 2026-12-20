// What the What if browser tests share: the page's saved run state, the paused tick, playback and the setup's steps.
import type { Page } from "playwright-core";
import { painted } from "../../../scripts/time-driver.ts";

export const SIZES = [[1440, 900], [1024, 768], [768, 1024], [390, 844]] as const;
/** Everything the page keeps for its runs: local storage and every saved-run store (holdings, money ledger, run id). */
export const savedState = (page: Page): Promise<string> => page.evaluate(async () => {
  const replacer = (_: string, value: unknown): unknown => (value instanceof Map ? { map: [...value.entries()] } : value);
  const db = await new Promise<IDBDatabase>((done, fail) => { const r = indexedDB.open("noopolis-saved-runs", 1); r.onsuccess = () => done(r.result); r.onerror = () => fail(r.error); });
  const stores: Record<string, unknown> = {};
  for (const name of [...db.objectStoreNames]) {
    stores[name] = await new Promise((done) => { const r = db.transaction(name).objectStore(name).getAll(); r.onsuccess = () => done(r.result); r.onerror = () => done("unreadable"); });
  }
  db.close();
  return JSON.stringify({ local: Object.fromEntries(Object.keys(localStorage).sort().map((key) => [key, localStorage.getItem(key)])), stores }, replacer);
});
export const liveTick = async (page: Page): Promise<number> => Number(await page.locator(".live-dock").getAttribute("data-live-tick"));

/** With `shots`, captures the inspector at each size and counts its axe findings with `audit`. */
export async function shoot(shots: string | undefined, audit: (page: Page, scope: string) => Promise<string[]>, page: Page, name: string, facts: Record<string, unknown>): Promise<void> {
  if (!shots) return;
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    await page.locator("#inspector").scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${shots}/${name}-${width}x${height}.png` });
    facts[`${name}-${width}x${height}-axe`] = (await audit(page, "#inspector")).length;
  }
  await page.setViewportSize({ width: SIZES[0][0], height: SIZES[0][1] });
}

/** The tick the paused clock settles on: once the clock reads paused and idle, a frame already in flight may still land,
 *  so the tick counts only when a drawn frame leaves it as it was. */
export async function settledTick(page: Page): Promise<number> {
  await page.getByRole("button", { name: "Play live simulation" }).waitFor();
  await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached" });
  for (let tick = await liveTick(page); ;) {
    await painted(page);
    const next = await liveTick(page);
    if (next === tick) return tick;
    tick = next;
  }
}
/** Plays at the fastest speed until the dock passes `tick`, then pauses and waits for the paused frame. */
export async function playPast(page: Page, tick: number): Promise<number> {
  await page.getByRole("button", { name: "Play live simulation" }).click();
  await page.waitForFunction((at) => Number(document.querySelector<HTMLElement>(".live-dock")?.dataset["liveTick"]) >= at, tick, { timeout: 120_000, polling: 100 });
  await page.getByRole("button", { name: "Pause live simulation" }).click();
  return settledTick(page);
}
export async function fastest(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Show session activity" }).click();
  await page.getByRole("region", { name: "Session activity" }).getByRole("radiogroup", { name: "Playback speed" }).getByRole("radio").last().click();
  await page.getByRole("button", { name: "Close session panel" }).click();
}
/** Goes to one of the setup's three steps. */
export async function step(page: Page, id: "moment" | "arms" | "measure"): Promise<void> {
  await page.locator(`#inspector [data-v33-branch-step="${id}"]`).click();
  await page.locator(`#inspector [data-v33-branch-step="${id}"][aria-current="step"]`).waitFor();
}
export async function openWhatIf(page: Page): Promise<void> {
  // The sheet can still be open from before a reset; its tab then is already the What if.
  if (await page.locator('#inspector[data-v33-view="whatif"]').isVisible()) return;
  await page.locator('[data-v33-tool="find"]').click();
  const find = page.locator(".v33-tool-dock-find");
  await find.getByRole("searchbox").fill("Brewed Awakening");
  await find.locator(".v33-dock-row:not([data-action='follow-agent'])", { hasText: "Brewed Awakening" }).first().click();
  await page.locator('#inspector [data-v33-place-nav="what-if"]').click();
  await page.locator('#inspector[data-v33-view="whatif"]').waitFor();
}

/** Resets the session from its activity panel, choosing the dialog's `choice`. */
export async function resetSession(page: Page, choice: "Cancel" | "Reset session"): Promise<void> {
  await page.getByRole("button", { name: "Show session activity" }).click();
  await page.getByRole("button", { name: "Reset session" }).click();
  await page.getByRole("dialog", { name: "Reset session?" }).getByRole("button", { name: choice, exact: true }).click();
  const close = page.getByRole("button", { name: "Close session panel" });
  if (await close.isVisible()) await close.click();
}
