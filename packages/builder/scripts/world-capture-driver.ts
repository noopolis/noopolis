// Saves what a person looking at the editor sees: the whole page, then the world pane alone with the given overlays
// stepped aside. Shared by open-debug-pointer.ts and the CLI's check-simulation.ts.
import type { Page } from "playwright-core";

export const worldPane = '.map-panel[data-pane="world"]';

/** Writes `page` (the whole page) and `world` (the world pane, `hide` made invisible first). Resolves the world shot. */
export async function captureWorld(page: Page, files: { page?: string; world: string }, hide: readonly string[] = []): Promise<Buffer> {
  if (files.page) await page.screenshot({ path: files.page });
  for (const selector of hide)
    await page.locator(selector).evaluateAll((els: HTMLElement[]) => { for (const el of els) el.style.visibility = "hidden"; });
  const world = await page.locator(worldPane).screenshot({ path: files.world });
  for (const selector of hide)
    await page.locator(selector).evaluateAll((els: HTMLElement[]) => { for (const el of els) el.style.visibility = ""; });
  return world;
}
