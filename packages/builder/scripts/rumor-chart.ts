// The lockdown rumor chart from a batch folder (rumor-batch.ts): the share of residents who have heard the rumor and
// the share repeating it, over the three days, one line per condition (the median over seeds) with a band from the
// lowest to the highest seed. Chat by colour, k by dash. Writes chart.svg, chart.html (the chart and a table) and
// chart.png from headless Chrome.
//   node --conditions=noopolis-source scripts/rumor-chart.ts --out=<batch dir>
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { rumorClock, RUMOR_TICKS_PER_DAY, tickAt } from "@noopolis/model";
import { launchChrome } from "./chrome-driver.ts";

interface Seeded { heard: number[]; repeating: number[] }
interface Condition { name: string; k: number; chat: string; seeds: Seeded[]; receipts: Record<string, unknown>[] }

const COLORS: Readonly<Record<string, string>> = { off: "#257de0", group: "#f47230", forwards: "#00b894" };
const CHAT_LABEL: Readonly<Record<string, string>> = { off: "no chat", group: "group chat", forwards: "forwards" };
const W = 1200, H = 570, PANEL = { top: 112, bottom: 480, left: [70, 680], width: 470 } as const;
const STEP = 6; // one point every 30 minutes

const median = (xs: readonly number[]): number => {
  const s = [...xs].sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] ?? 0 : ((s[m - 1] ?? 0) + (s[m] ?? 0)) / 2;
};
const esc = (text: string): string => text.replace(/&/gu, "&amp;").replace(/</gu, "&lt;").replace(/>/gu, "&gt;");

/** Reads every condition and seed of a batch folder. */
export async function readBatch(out: string): Promise<Condition[]> {
  const conditions: Condition[] = [];
  for (const name of (await readdir(out)).sort()) {
    const match = /^k(\d)-(off|group|forwards)$/u.exec(name);
    if (!match) continue;
    const seeds: Seeded[] = [], receipts: Record<string, unknown>[] = [];
    for (const seed of (await readdir(path.join(out, name))).filter((s) => s.startsWith("seed-")).sort()) {
      const rows = (await readFile(path.join(out, name, seed, "curves.csv"), "utf8")).trim().split("\n").slice(1).map((r) => r.split(","));
      seeds.push({ heard: rows.map((r) => Number(r[4])), repeating: rows.map((r) => Number(r[5])) });
      receipts.push(JSON.parse(await readFile(path.join(out, name, seed, "receipt.json"), "utf8")) as Record<string, unknown>);
    }
    if (seeds.length) conditions.push({ name, k: Number(match[1]), chat: match[2] ?? "off", seeds, receipts });
  }
  const order = ["off", "group", "forwards"];
  return conditions.sort((a, b) => a.k - b.k || order.indexOf(a.chat) - order.indexOf(b.chat));
}

function panel(index: 0 | 1, title: string, key: keyof Seeded, conditions: readonly Condition[], ticks: number): string {
  const x0 = PANEL.left[index], w = PANEL.width, y0 = PANEL.top, h = PANEL.bottom - PANEL.top;
  const x = (t: number): number => x0 + (t / (ticks - 1)) * w, y = (v: number): number => y0 + h - v * h;
  const parts = [`<text x="${x0}" y="${y0 - 14}" class="panel">${esc(title)}</text>`];
  for (const v of [0, 0.25, 0.5, 0.75, 1]) {
    parts.push(`<line x1="${x0}" x2="${x0 + w}" y1="${y(v)}" y2="${y(v)}" class="${v === 0 ? "base" : "grid"}"/>`,
      `<text x="${x0 - 8}" y="${y(v) + 4}" class="axis" text-anchor="end">${v * 100}%</text>`);
  }
  for (let day = 0; day <= ticks / RUMOR_TICKS_PER_DAY; day++) for (const hour of [7, 19]) {
    const t = Math.min(ticks - 1, tickAt(day, hour));
    if (t < 0 || t > ticks - 1 || (day * RUMOR_TICKS_PER_DAY >= ticks && hour === 19)) continue;
    parts.push(`<line x1="${x(t)}" x2="${x(t)}" y1="${y0 + h}" y2="${y0 + h + 5}" class="base"/>`,
      `<text x="${x(t)}" y="${y0 + h + 20}" class="axis" text-anchor="middle">${esc(day * RUMOR_TICKS_PER_DAY >= ticks ? "Sat 07:00" : rumorClock(t))}</text>`);
  }
  for (const c of conditions) {
    const color = COLORS[c.chat] ?? "#888", lo: string[] = [], hi: string[] = [], mid: string[] = [];
    for (let t = 0; t < ticks; t += STEP) {
      const vs = c.seeds.map((s) => s[key][t] ?? 0);
      lo.push(`${x(t).toFixed(1)},${y(Math.min(...vs)).toFixed(1)}`);
      hi.unshift(`${x(t).toFixed(1)},${y(Math.max(...vs)).toFixed(1)}`);
      mid.push(`${x(t).toFixed(1)},${y(median(vs)).toFixed(1)}`);
    }
    if (c.seeds.length > 1) parts.push(`<polygon points="${[...lo, ...hi].join(" ")}" fill="${color}" fill-opacity="0.12"/>`);
    parts.push(`<polyline points="${mid.join(" ")}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round"${c.k > 1 ? ' stroke-dasharray="7 5"' : ""}><title>${esc(`k = ${c.k}, ${CHAT_LABEL[c.chat] ?? c.chat}`)}</title></polyline>`);
  }
  return parts.join("\n");
}

/** The chart as one SVG document. */
export function chartSvg(conditions: readonly Condition[]): string {
  const ticks = conditions[0]?.seeds[0]?.heard.length ?? 0, seeds = Math.max(...conditions.map((c) => c.seeds.length));
  const legend = conditions.map((c, i) => {
    const lx = 70 + i * 185, color = COLORS[c.chat] ?? "#888";
    return `<line x1="${lx}" x2="${lx + 28}" y1="62" y2="62" stroke="${color}" stroke-width="2"${c.k > 1 ? ' stroke-dasharray="7 5"' : ""}/>` +
      `<text x="${lx + 36}" y="66" class="legend">${esc(`k = ${c.k}, ${CHAT_LABEL[c.chat] ?? c.chat}`)}</text>`;
  }).join("\n");
  const note = seeds > 1 ? `Median of ${seeds} seeds; band from the lowest to the highest seed.` : "One seed (pilot).";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="system-ui, sans-serif">
<style>.title{font-size:20px;font-weight:600;fill:#1a1a1a}.sub,.axis,.legend{font-size:13px;fill:#555}.panel{font-size:15px;font-weight:600;fill:#1a1a1a}.grid{stroke:#e6e6e6}.base{stroke:#999}</style>
<rect width="${W}" height="${H}" fill="#ffffff"/>
<text x="70" y="30" class="title">A toilet paper rumor in a lockdown building, Almagro, 25 to 28 March 2020 (modeled)</text>
<text x="70" y="${H - 34}" class="sub">${esc(`68 residents of Palacio Raggio. k = distinct people heard from in 24 h before repeating. ${note}`)}</text>
<text x="70" y="${H - 14}" class="sub">Modeled behavior, not validated human behavior.</text>
${legend}
${panel(0, "Heard it", "heard", conditions, ticks)}
${panel(1, "Repeating it", "repeating", conditions, ticks)}
</svg>`;
}

function tableHtml(conditions: readonly Condition[]): string {
  const cell = (c: Condition, read: (r: Record<string, unknown>) => number): number[] =>
    c.receipts.map((r) => read(typeof r["result"] === "object" && r["result"] !== null ? Object.fromEntries(Object.entries(r["result"])) : {}));
  const num = (v: unknown): number => typeof v === "number" ? v : -1;
  const when = (ticks: number[]): string => {
    const hit = ticks.filter((t) => t >= 0);
    return hit.length * 2 > ticks.length ? `${rumorClock(Math.round(median(hit)))} (${hit.length} of ${ticks.length})` : `not in most runs (${hit.length} of ${ticks.length})`;
  };
  const rows = conditions.map((c) => `<tr><td>k = ${c.k}, ${esc(CHAT_LABEL[c.chat] ?? c.chat)}</td><td>${c.seeds.length}</td>` +
    `<td>${esc(when(cell(c, (r) => num(r["heard_half_tick"]))))}</td>` +
    `<td>${median(cell(c, (r) => num(r["heard_final"])))} of 68</td><td>${median(cell(c, (r) => num(r["repeating_peak"])))}</td>` +
    `<td>${esc(when(cell(c, (r) => num(r["shelves_empty_tick"]))))}</td></tr>`).join("\n");
  return `<table><thead><tr><th>Condition</th><th>Seeds</th><th>Half heard it (median)</th><th>Heard it by the end (median)</th><th>Peak repeating (median)</th><th>Shelf empty (median)</th></tr></thead><tbody>${rows}</tbody></table>`;
}

/** Writes a batch folder's chart.svg, chart.html and chart.png; returns the PNG's path. */
export async function writeChart(out: string): Promise<string> {
  const conditions = await readBatch(out);
  if (!conditions.length) throw new Error(`No runs in ${out}.`);
  const svg = chartSvg(conditions);
  await writeFile(path.join(out, "chart.svg"), svg);
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Lockdown rumor chart</title>
<style>body{margin:0;background:#fff;font-family:system-ui,sans-serif;color:#1a1a1a}main{width:${W}px;padding-bottom:16px}
table{border-collapse:collapse;margin:0 0 0 70px;font-size:13px}th,td{text-align:left;padding:4px 14px 4px 0;border-bottom:1px solid #e6e6e6}th{color:#555;font-weight:600}</style>
</head><body><main id="chart">${svg}${tableHtml(conditions)}</main></body></html>`;
  await writeFile(path.join(out, "chart.html"), html);
  const browser = await launchChrome();
  try {
    const page = await browser.newPage({ viewport: { width: W, height: H + 260 }, deviceScaleFactor: 2 });
    await page.setContent(html);
    await page.locator("#chart").screenshot({ path: path.join(out, "chart.png") });
  } finally { await browser.close(); }
  return path.join(out, "chart.png");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  console.log(`wrote ${await writeChart(path.resolve(process.argv.find((a) => a.startsWith("--out="))?.slice(6) ?? ""))}`);
