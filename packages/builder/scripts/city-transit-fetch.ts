// Downloads a city's OpenStreetMap public transport route relations once, inside the bounding box of its
// city.json `map.fetch`, into .local/osm/<id>/transit.json (ignored by git).
// scripts/city-transit-bake.ts turns it into packages/registry/cities/<id>/transit.json.
// Nothing at run time reads OpenStreetMap.
//   node packages/builder/scripts/city-transit-fetch.ts <id>
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { parseCityDefinition } from "@noopolis/model";

const id = process.argv[2] ?? "";
if (!id) throw Error("Usage: node packages/builder/scripts/city-transit-fetch.ts <city-id>");

const city = parseCityDefinition(
  JSON.parse(await readFile(new URL(`../../registry/cities/${id}/city.json`, import.meta.url), "utf8")),
  id,
);
const outDir = new URL(`../../../.local/osm/${id}/`, import.meta.url);
const outFile = new URL("transit.json", outDir);

const mirrors = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
];

// Union bounding box of the city's fetch boxes, slightly padded so boundary stops and ways stay intact.
const south = Math.min(...city.map.fetch.map((b) => b[0])) - 0.002;
const west = Math.min(...city.map.fetch.map((b) => b[1])) - 0.003;
const north = Math.max(...city.map.fetch.map((b) => b[2])) + 0.002;
const east = Math.max(...city.map.fetch.map((b) => b[3])) + 0.003;
const bbox = `${south.toFixed(5)},${west.toFixed(5)},${north.toFixed(5)},${east.toFixed(5)}`;

const query = `[out:json][timeout:180];
relation["type"="route"]["route"~"^(tram|bus|subway|light_rail|train|ferry)$"](${bbox})->.rels;
.rels out body;
(
  node(r.rels:"stop")(${bbox});
  node(r.rels:"stop_entry_only")(${bbox});
  node(r.rels:"stop_exit_only")(${bbox});
  node(r.rels:"platform")(${bbox});
  node(r.rels:"platform_entry_only")(${bbox});
  node(r.rels:"platform_exit_only")(${bbox});
  node["railway"="subway_entrance"](${bbox});
);
out body qt;
(
  way(r.rels:"platform")(${bbox});
  way(r.rels:"platform_entry_only")(${bbox});
  way(r.rels:"platform_exit_only")(${bbox});
);
out center tags qt;
way(r.rels)(${bbox});
out geom qt;`;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms); });

function validOverpassJson(text: string): boolean {
  if (!text.trimStart().startsWith("{")) return false;
  try {
    const parsed = JSON.parse(text) as { elements?: unknown[]; remark?: string };
    return Array.isArray(parsed.elements) && parsed.elements.length > 0 && !parsed.remark?.includes("runtime error");
  } catch {
    return false;
  }
}

await mkdir(outDir, { recursive: true });
if (existsSync(outFile) && !process.argv.includes("--force")) {
  const cached = await readFile(outFile, "utf8").catch(() => "");
  if (validOverpassJson(cached)) {
    const parsed = JSON.parse(cached) as { elements: unknown[] };
    console.log(`${id}: cached (${parsed.elements.length} elements)`);
    process.exit(0);
  }
}

let saved = false;
for (let attempt = 0; attempt < 3 && !saved; attempt++) {
  if (attempt > 0) await sleep(4_000 * attempt);
  for (const mirror of mirrors) {
    console.log(`${id}: querying ${new URL(mirror).host} (attempt ${attempt + 1})...`);
    const response = await fetch(mirror, {
      method: "POST",
      headers: { "User-Agent": "noopolis-transit-bake/1", Accept: "application/json" },
      body: new URLSearchParams({ data: query }),
      signal: AbortSignal.timeout(90_000),
    }).catch(() => null);
    const text = response?.ok ? await response.text().catch(() => "") : "";
    if (validOverpassJson(text)) {
      await writeFile(outFile, text);
      const parsed = JSON.parse(text) as { elements: { type: string }[] };
      const rels = parsed.elements.filter((e) => e.type === "relation").length;
      const nodes = parsed.elements.filter((e) => e.type === "node").length;
      const ways = parsed.elements.filter((e) => e.type === "way").length;
      console.log(`${id}: saved ${rels} relations, ${nodes} stop nodes, ${ways} ways (${(text.length / 1e6).toFixed(2)} MB)`);
      saved = true;
      break;
    }
    console.warn(`${id}: ${new URL(mirror).host} failed (${response?.status ?? "network"})`);
    await sleep(2_000);
  }
}

if (!saved) {
  throw Error(`Failed to fetch Overpass transit relations for ${id}.`);
}
