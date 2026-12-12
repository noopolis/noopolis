// pnpm city:drift <output directory> [--only=123,456] [--extra=789] [--no-shots]
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { roofSurvey } from "./city-map-bake-roofs.ts";
import { scan, type Row, type Scan } from "./city-drift-scan.ts";
import { openAmsterdam, setPose, settled, type Pose } from "./amsterdam-look-probe.ts";
import { launchChrome } from "./chrome-driver.ts";
import { serveDist } from "./static-site-driver.ts";

const fmt = (n: number) => Number(n.toFixed(3));
const escape = (v: string) => v.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

function pose(b: Row): Pose {
  const yaw = 0.53, tilt = 0.79, d = Math.max(9, b.span * 1.65, b.height * 1.45), side = d * Math.cos(tilt);
  return { anchor: [b.x + side * Math.sin(yaw), b.height * 0.63 + d * Math.sin(tilt), b.z + side * Math.cos(yaw)],
    yaw, tilt, zoom: 30, captureFov: 48 };
}

async function screenshots(folder: string, rows: Row[]) {
  const site = await serveDist();
  try {
    const browser = await launchChrome();
    try {
      const page = await browser.newPage({ viewport: { width: 720, height: 540 } });
      const errors: string[] = [];
      page.on("pageerror", e => errors.push(e.message));
      await openAmsterdam(page, site.origin, pose(rows[0]!), true);
      await page.addStyleTag({ content: "body *{visibility:hidden!important}body #orbit{visibility:visible!important}" });
      for (const b of rows) {
        await setPose(page, pose(b));
        await settled(page);
        await page.evaluate(minute => window.dispatchEvent(new CustomEvent("noopolis:capture-frame", { detail: { fraction: 0, minute } })),
          b.missingRed ? 1350 : 780);
        await settled(page);
        await page.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
        await page.locator("#orbit").screenshot({ path: path.join(folder, b.index + ".jpg"), quality: 90 });
        if (errors.length) throw Error(errors.join("\n"));
      }
    } finally { await browser.close(); }
  } finally { await site.close(); }
}

function html(result: Scan, shown: Row[], pictures: boolean): string {
  const counts = Object.entries(result.counts).sort((a, b) => b[1] - a[1])
    .map(([k, v]) => {
      const n = k === "roof-error" ? result.matched : k === "missing-red" ? result.rows.filter(b => b.red).length : result.total;
      return `<tr><th>${k}</th><td>${v}</td><td>${n ? (100 * (1 - v / n)).toFixed(2) + "%" : "n/a"}</td></tr>`;
    }).join("");
  const card = (b: Row, i: number) => `<article>
    ${pictures ? `<a href="${b.index}.jpg"><img loading="lazy" src="${b.index}.jpg" alt="Amsterdam building ${b.index}"></a>` : ""}
    <div><small>${i + 1} / ${escape(b.kind)} / map #${b.index}</small>
    <h2>${escape(b.name || "Building " + b.index)}</h2>
    <p>${b.lat.toFixed(6)}, ${b.lon.toFixed(6)}</p>
    <p>OSM ${b.osm || "unmatched"}<br>${escape(b.bag || "No BAG match")}</p>
    <strong>${b.failures.join(", ") || "No flags"}</strong>
    <p>Mean roof error ${b.maeM === null ? "unknown" : fmt(b.maeM) + " m"}<br>
    Wall gap ${fmt(b.shortM)} m / protrusion ${fmt(b.throughM)} m<br>
    Uncovered ${fmt(100*b.uncovered)}% / outside ${fmt(100*b.outside)}%<br>
    Open step ${fmt(b.openM)} m / clipped bays ${b.clipped} / missing red ${b.missingRed}</p></div></article>`;
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Amsterdam building drift</title><style>
body{max-width:1180px;margin:3rem auto;padding:0 1rem;background:#f4f3ef;color:#162622;font:16px/1.45 system-ui}
main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(345px,100%),1fr));gap:18px}article{background:white;overflow-wrap:anywhere}
article div{padding:18px}h2,p{margin:6px 0}img{width:100%;display:block}strong{color:#a73519}
table{width:min(100%,36rem);margin:18px 0;border-collapse:collapse}th,td{border-bottom:1px solid #ccc;padding:4px;text-align:left}td{text-align:right}
</style><h1>Amsterdam building drift</h1>
<p>${result.total} rendered buildings and parts. ${result.matched} compared with LoD2.2. <a href="ranked.csv">All measurements</a></p>
<p>${escape(result.attribution)}. Survey elevations relative to local ground. Approximate measurements from sampled surfaces.</p>
<table><caption>Buildings per check. A building can fail several checks.</caption><tr><th>Check</th><th>Flagged</th><th>Unflagged</th></tr>${counts}</table>
<h2>First ${shown.length} by severity</h2><main>${shown.map(card).join("")}</main></html>`;
}

function csv(rows: Row[]) {
  const fields = Object.keys(rows[0]!) as (keyof Row)[];
  const cell = (v: Row[keyof Row]) => {
    if (typeof v === "number") return String(Number(v.toFixed(7)));
    const text = Array.isArray(v) ? v.join(" ") : v ?? "";
    return '"' + (/^[=+@-]/.test(text) ? "'" : "") + text.replaceAll('"', '""') + '"';
  };
  return [fields.join(","), ...rows.map(b => fields.map(k => cell(b[k])).join(","))].join("\n") + "\n";
}

const ids = (s?: string) => {
  if (s !== undefined && !/^\d+(,\d+)*$/.test(s)) throw Error("Use comma-separated map indices.");
  return new Set(s ? s.split(",").map(Number) : []);
};
const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  help: { type: "boolean" }, only: { type: "string" }, extra: { type: "string" }, "no-shots": { type: "boolean" },
} });
if (values.help) {
  console.log("pnpm city:drift [directory] [--only=123,456] [--extra=789] [--no-shots]");
  process.exit(0);
}
const dest = path.resolve(positionals[0] ?? ".local/building-drift");
const source = new URL("../../../.local/3dbag/amsterdam/", import.meta.url);
const manifest = JSON.parse(await readFile(new URL("tiles.json", source), "utf8")) as string[];
const tiles = (await readdir(source)).filter(f => f.endsWith(".city.json.gz"));
if (!manifest.length || manifest.length !== tiles.length || !manifest.every(id => tiles.includes(id.replaceAll("/", "-") + ".city.json.gz")))
  throw Error("Incomplete or stale 3D BAG cache. Refresh with city-roofs-fetch.ts amsterdam.");
const survey = await roofSurvey("amsterdam");
const result = scan(survey, values.only ? ids(values.only) : undefined);
const { rows, ...summary } = result;
if (!summary.matched && !values.only) throw Error("No 3D BAG measurements");
console.log(JSON.stringify(summary, null, 2));
await mkdir(dest, { recursive: true });
await writeFile(path.join(dest, "ranked.csv"), csv(rows));
await writeFile(path.join(dest, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
const shown = rows.slice(0, 50), extra = ids(values.extra);
if (!values["no-shots"]) await screenshots(dest, [...shown, ...rows.slice(50).filter(b => extra.has(b.index))]);
await writeFile(path.join(dest, "index.html"), html(result, shown, !values["no-shots"]));
