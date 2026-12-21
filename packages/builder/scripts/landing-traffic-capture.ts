import { once } from "node:events";
import { createReadStream, createWriteStream } from "node:fs";
import { finished } from "node:stream/promises";
import { createInterface } from "node:readline";
import type { CDPSession, Page } from "playwright-core";

export interface TrafficSample {
  id: string;
  mode: string;
  x: number;
  y: number;
  depth: number;
  at: readonly number[];
  heading?: number;
  stopped: boolean;
  service?: string;
}

export interface TrafficFrame {
  frame: number;
  items: TrafficSample[];
  visible?: { id: string; ratio: number; stopped: boolean }[];
}

export const screenshot = (cdp: CDPSession): Promise<{ data: string }> =>
  cdp.send("Page.captureScreenshot", { format: "png", optimizeForSpeed: true });

export class TrafficCapture {
  readonly frames: TrafficFrame[] = [];

  async sample(page: Page, cdp: CDPSession, frame: number, lastFrame: number, picture: string, station: boolean): Promise<void> {
    const items = await page.evaluate(() => {
      const detail = { items: [] as TrafficSample[] };
      window.dispatchEvent(new CustomEvent("noopolis:capture-traffic", { detail }));
      return detail.items;
    });
    const previous = this.frames.at(-1)?.items ?? [];
    const observation: TrafficFrame = { frame, items };
    this.frames.push(observation);
    if (frame % 6 !== 0 && frame !== lastFrame) return;
    const closest = (choices: TrafficSample[]) => choices.sort((a, b) => b.depth - a.depth)[0];
    const passing = items.filter(item => {
      const before = previous.find(({ id }) => id === item.id);
      return !!before && (Math.hypot(item.x - before.x, item.y - before.y) >= 1 ||
        Math.hypot((item.at[0] ?? 0) - (before.at[0] ?? 0), (item.at[2] ?? 0) - (before.at[2] ?? 0)) >= 0.01);
    });
    const candidates = station ? [closest(items.filter(item => item.mode === "train" && item.service))]
      : [closest(passing.filter(item => item.mode === "tram")),
        closest(passing.filter(item => ["drive", "van", "taxi", "bus"].includes(item.mode)))];
    for (const candidate of candidates) {
      if (!candidate) continue;
      // Cohorts can place coincident bodies. They contribute one visible silhouette.
      const ids = items.filter(item => item.mode === candidate.mode &&
        Math.hypot(...item.at.map((n, i) => n - (candidate.at[i] ?? 0))) < 0.03).map(item => item.id);
      await hide(page, ids);
      try {
        const hidden = await screenshot(cdp);
        const ratio = await changedPixels(page, picture, hidden.data);
        (observation.visible ??= []).push({ id: candidate.id, ratio, stopped: candidate.stopped });
      } finally {
        await hide(page, null);
      }
    }
  }

  // One frame per line: a view over busy streets records more than the longest string a JS engine holds.
  async write(file: string): Promise<void> {
    const out = createWriteStream(file);
    for (const frame of this.frames) if (!out.write(JSON.stringify(frame) + "\n")) await once(out, "drain");
    out.end();
    await finished(out);
  }
}

export async function readTraffic(file: string): Promise<TrafficFrame[]> {
  const frames: TrafficFrame[] = [];
  for await (const line of createInterface({ input: createReadStream(file), crlfDelay: Infinity })) {
    if (line) frames.push(JSON.parse(line) as TrafficFrame);
  }
  return frames;
}

async function hide(page: Page, ids: string[] | null): Promise<void> {
  await page.evaluate(detail => window.dispatchEvent(new CustomEvent("noopolis:capture-hide-actors", { detail })), ids);
}

// Render the same instant with and without one body. The difference measures pixels the body actually
// covers, so a body behind the station canopy cannot pass based on its projected size.
async function changedPixels(page: Page, picture: string, background: string): Promise<number> {
  return page.evaluate(async (images) => {
    const canvas = new OffscreenCanvas(480, 270), ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw Error("The pixel measurement canvas could not open.");
    const rgba = await Promise.all(images.map(async (data) => {
      const response = await fetch("data:image/png;base64," + data);
      const bitmap = await createImageBitmap(await response.blob());
      return bitmap;
    }));
    const pixels = rgba.map(bitmap => {
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    });
    const [a, b] = pixels;
    if (!a || !b) throw Error("Two captures are required for pixel comparison.");
    let changed = 0;
    for (let i = 0; i < a.length; i += 4) {
      if (Math.max(Math.abs(a[i]! - b[i]!), Math.abs(a[i + 1]! - b[i + 1]!), Math.abs(a[i + 2]! - b[i + 2]!)) >= 30) changed++;
    }
    return changed / (canvas.width * canvas.height);
  }, [picture, background]);
}
