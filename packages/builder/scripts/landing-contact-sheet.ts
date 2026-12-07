import { readFile } from "node:fs/promises";
import { launchChrome } from "./chrome-driver.ts";

export type ContactQuintet = { id: string; frames: readonly [string, string, string, string, string] };

export async function buildContactSheet(quintets: readonly ContactQuintet[], outPng: string): Promise<void> {
  if (!quintets.length) return;
  const labels = ["0%", "25%", "50%", "75%", "100%"] as const;
  const cols = labels.length;
  const rowsHtml: string[] = [];
  for (const row of quintets) {
    const cells: string[] = [];
    for (let c = 0; c < cols; c++) {
      const b64 = (await readFile(row.frames[c]!)).toString("base64");
      cells.push(`<figure class="cell"><img src="data:image/png;base64,${b64}" /><figcaption>${row.id} &middot; ${labels[c]}</figcaption></figure>`);
    }
    rowsHtml.push(`<div class="row">${cells.join("")}</div>`);
  }
  const cellW = 360, cellH = 203, gap = 8, pad = 12;
  const totalW = pad * 2 + cellW * cols + gap * (cols - 1);
  const totalH = pad * 2 + quintets.length * (cellH + 24) + Math.max(0, quintets.length - 1) * gap;
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { background: #121318; color: #f2f3f6; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; padding: ${pad}px; width: ${totalW}px; }
    .row { display: grid; grid-template-columns: repeat(${cols}, ${cellW}px); gap: ${gap}px; margin-bottom: ${gap}px; }
    .row:last-child { margin-bottom: 0; }
    .cell { background: #1a1c24; border-radius: 4px; overflow: hidden; }
    .cell img { display: block; width: ${cellW}px; height: ${cellH}px; object-fit: cover; }
    .cell figcaption { height: 24px; line-height: 24px; padding: 0 8px; font-size: 13px; font-weight: 600; color: #e5e7ef; }
  </style></head><body>${rowsHtml.join("")}</body></html>`;

  const browser = await launchChrome();
  try {
    const page = await browser.newPage({ viewport: { width: totalW, height: totalH }, deviceScaleFactor: 1 });
    await page.setContent(html, { waitUntil: "load" });
    await page.screenshot({ path: outPng, type: "png", fullPage: true });
  } finally {
    await browser.close();
  }
}

export async function buildMotionStrip(motionStripPaths: readonly string[], stripPath: string): Promise<void> {
  const stripHtml = `<!doctype html><html><head><meta charset="utf-8"><style>
    body { margin:0; background:#121318; display:flex; gap:0; }
    img { width:240px; height:135px; object-fit:cover; display:block; }
  </style></head><body>${(await Promise.all(motionStripPaths.map(async (p) => {
    const b64 = (await readFile(p)).toString("base64");
    return `<img src="data:image/png;base64,${b64}" />`;
  }))).join("")}</body></html>`;
  const browser = await launchChrome();
  try {
    const page = await browser.newPage({ viewport: { width: 240 * motionStripPaths.length, height: 135 } });
    await page.setContent(stripHtml, { waitUntil: "load" });
    await page.screenshot({ path: stripPath, type: "png" });
  } finally {
    await browser.close();
  }
}
