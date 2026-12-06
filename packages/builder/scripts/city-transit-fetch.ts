// Downloads a city's OpenStreetMap public transport route relations once, inside the bounding box of its
// city.json `map.fetch`, into .local/osm/<id>/transit.json (ignored by git).
// scripts/city-transit-bake.ts turns it into packages/registry/cities/<id>/transit.json.
// Nothing at run time reads OpenStreetMap.
//   node packages/builder/scripts/city-transit-fetch.ts <id>
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { parseCityDefinition } from "@noopolis/model";
import { CITY_TIMETABLES, CITY_TRANSIT_OPTIONS, type CityLineTimetable, type CityTransitBakeOptions } from "./city-transit-timetables.ts";

const mirrors = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
];

const queryFor = (relFilter: string, bbox: string, includeEntrances = false): string => `[out:json][timeout:180];
${relFilter}->.rels;
.rels out body;
(
  node(r.rels:"stop")(${bbox});
  node(r.rels:"stop_entry_only")(${bbox});
  node(r.rels:"stop_exit_only")(${bbox});
  node(r.rels:"platform")(${bbox});
  node(r.rels:"platform_entry_only")(${bbox});
  node(r.rels:"platform_exit_only")(${bbox});${includeEntrances ? `\n  node["railway"="subway_entrance"](${bbox});` : ""}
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

export function buildTransitFetchBatches(
  bbox: string,
  specs: readonly CityLineTimetable[] | undefined,
  options: CityTransitBakeOptions = {},
): { label: string; query: string }[] {
  const batchQueries: { label: string; query: string }[] = [];
  if (specs?.length) {
    const byRoute = new Map<string, string[]>();
    for (const s of specs) {
      const key = [...s.osmRoutes].sort().join("|");
      const list = byRoute.get(key) ?? [];
      if (!list.includes(s.ref)) list.push(s.ref);
      byRoute.set(key, list);
    }
    const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    for (const [routeKey, refs] of byRoute) {
      for (let i = 0; i < refs.length; i += 4) {
        const slice = refs.slice(i, i + 4);
        const filter = `relation["type"="route"]["route"~"^(${routeKey})$"]["ref"~"^(${slice.map(esc).join("|")})$"](${bbox})`;
        batchQueries.push({ label: `${routeKey}:${slice.join(",")}`, query: queryFor(filter, bbox) });
      }
    }
    const entranceMode = options.subwayEntrances ?? "hub";
    if (entranceMode !== "none" && specs.some((s) => s.mode === "subway" || (s.underground && s.mode === "train"))) {
      batchQueries.push({ label: "subway_entrances", query: `[out:json][timeout:60];node["railway"="subway_entrance"](${bbox});out body qt;` });
    }
  } else {
    const includeEntrances = (options.subwayEntrances ?? "hub") !== "none";
    batchQueries.push({
      label: "all",
      query: queryFor(`relation["type"="route"]["route"~"^(tram|bus|subway|light_rail|train|ferry)$"](${bbox})`, bbox, includeEntrances),
    });
  }
  return batchQueries;
}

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

async function fetchQuery(id: string, label: string, query: string): Promise<{ type: string; id: number }[]> {
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await sleep(4_000 * attempt);
    for (const mirror of mirrors) {
      console.log(`${id} [${label}]: querying ${new URL(mirror).host} (attempt ${attempt + 1})...`);
      const response = await fetch(mirror, {
        method: "POST",
        headers: { "User-Agent": "noopolis-transit-bake/1", Accept: "application/json" },
        body: new URLSearchParams({ data: query }),
        signal: AbortSignal.timeout(90_000),
      }).catch(() => null);
      const text = response?.ok ? await response.text().catch(() => "") : "";
      if (validOverpassJson(text)) {
        const parsed = JSON.parse(text) as { elements: { type: string; id: number }[] };
        console.log(`${id} [${label}]: ${parsed.elements.length} elements`);
        return parsed.elements;
      }
      console.warn(`${id} [${label}]: ${new URL(mirror).host} failed (${response?.status ?? "network"})`);
      await sleep(2_000);
    }
  }
  throw Error(`Failed to fetch Overpass transit relations for ${id} [${label}].`);
}

async function main(): Promise<void> {
  const id = process.argv[2] ?? "";
  if (!id) throw Error("Usage: node packages/builder/scripts/city-transit-fetch.ts <city-id>");

  const city = parseCityDefinition(
    JSON.parse(await readFile(new URL(`../../registry/cities/${id}/city.json`, import.meta.url), "utf8")),
    id,
  );
  const outDir = new URL(`../../../.local/osm/${id}/`, import.meta.url);
  const outFile = new URL("transit.json", outDir);

  // Union bounding box of the city's fetch boxes, slightly padded so boundary stops and ways stay intact.
  const south = Math.min(...city.map.fetch.map((b) => b[0])) - 0.002;
  const west = Math.min(...city.map.fetch.map((b) => b[1])) - 0.003;
  const north = Math.max(...city.map.fetch.map((b) => b[2])) + 0.002;
  const east = Math.max(...city.map.fetch.map((b) => b[3])) + 0.003;
  const bbox = `${south.toFixed(5)},${west.toFixed(5)},${north.toFixed(5)},${east.toFixed(5)}`;

  const specs = !process.argv.includes("--all") ? CITY_TIMETABLES[id] : undefined;
  const batchQueries = buildTransitFetchBatches(bbox, specs, CITY_TRANSIT_OPTIONS[id]);

  await mkdir(outDir, { recursive: true });
  if (existsSync(outFile) && !process.argv.includes("--force")) {
    const cached = await readFile(outFile, "utf8").catch(() => "");
    if (validOverpassJson(cached)) {
      const parsed = JSON.parse(cached) as { elements: unknown[] };
      console.log(`${id}: cached (${parsed.elements.length} elements)`);
      process.exit(0);
    }
  }

  const byKey = new Map<string, { type: string; id: number }>();
  for (const batch of batchQueries) {
    for (const el of await fetchQuery(id, batch.label, batch.query)) byKey.set(`${el.type}/${el.id}`, el);
    if (batchQueries.length > 1) await sleep(1_500);
  }
  const elements = [...byKey.values()];
  const outText = JSON.stringify({ elements });
  await writeFile(outFile, outText);
  const rels = elements.filter((e) => e.type === "relation").length;
  const nodes = elements.filter((e) => e.type === "node").length;
  const ways = elements.filter((e) => e.type === "way").length;
  console.log(`${id}: saved ${rels} relations, ${nodes} nodes, ${ways} ways (${(outText.length / 1e6).toFixed(2)} MB)`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
