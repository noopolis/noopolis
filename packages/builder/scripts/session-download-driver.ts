// The timeline playback a "Download session" click saved: the run zip's noopolis/session.jsonl, or the bare JSONL an
// edited run downloads. A leaf driver, so browser tests under src/ can read it (the app's reader is sessionPlayback).
import { readFile } from "node:fs/promises";
import { unzipSync } from "fflate";
import type { Page } from "playwright-core";

const PLAYBACK = "noopolis/session.jsonl";

export function sessionDownload(bytes: Uint8Array): Buffer {
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) return Buffer.from(bytes);
  const playback = unzipSync(bytes, { filter: (file) => file.name === PLAYBACK })[PLAYBACK];
  if (!playback) throw Error("The run zip holds no " + PLAYBACK + ".");
  return Buffer.from(playback);
}

// V33's Export button opens the Export sheet; the Project ZIP tab downloads the project archive.
export async function downloadProjectZip(page: Page, savePath?: string): Promise<Buffer> {
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: /^Export / });
  await sheet.getByRole("button", { name: /^Project ZIP/ }).click();
  const pending = page.waitForEvent("download");
  await sheet.getByRole("button", { name: "Download project ZIP" }).click();
  const saved = await pending;
  let bytes: Buffer;
  if (savePath) {
    await saved.saveAs(savePath);
    bytes = await readFile(savePath);
  } else {
    bytes = await readFile(await saved.path());
  }
  const close = sheet.getByRole("button", { name: "Close export" });
  if (await close.isVisible()) await close.click();
  return bytes;
}
