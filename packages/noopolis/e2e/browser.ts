// Shared setup for the headless Chrome tests. They skip unless NOOPOLIS_PLAYWRIGHT names the Playwright package.
import type { Server } from "node:http";
import type { Page } from "playwright-core";

export { driver, launchChrome as launch } from "@noopolis/builder/drivers/chrome";

export const closed = (server: Server): Promise<void> => new Promise((resolve) => server.close(() => resolve()));

/** Rectangles keyed by an element attribute, read inside the page. */
export interface Box { x: number; y: number; w: number; h: number }

/** Downloads the project ZIP the way a person does in V33: Export, Project ZIP, Download project ZIP. Returns its path. */
export async function exportProjectZip(page: Page): Promise<string> {
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: /^Export / });
  await sheet.getByRole("button", { name: /^Project ZIP/ }).click();
  const download = page.waitForEvent("download");
  await sheet.getByRole("button", { name: "Download project ZIP" }).click();
  const file = await (await download).path();
  await sheet.getByRole("button", { name: "Close export" }).click();
  return file;
}
