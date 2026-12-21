// Downloads a city's open data (city.json `map.imports`) into .local/osm/<id>/open-data/ and writes it beside the
// OpenStreetMap download as import-<kind>.json, in the elements form the bake reads. Run it after the fetch and
// before the bake (docs/cities.md):
//   node --conditions=noopolis-source packages/builder/scripts/city-map-import.ts <id>
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { parseCityDefinition } from "@noopolis/model";
import { importBuildings, importTrees, localMetres, nearIndex, ringIndex, type ImportedElement, type LatLon } from "./city-map-import-core.ts";
import { csvRows, readPolygons } from "./city-map-shapefile.ts";
import type { Ring } from "./city-map-union.ts";

interface OsmElement { type: string; tags?: Record<string, string>; lat?: number; lon?: number; geometry?: LatLon[];
  members?: { role: string; geometry?: LatLon[] }[] }

const id = process.argv[2] ?? "";
const city = parseCityDefinition(JSON.parse(await readFile(new URL(`../../registry/cities/${id}/city.json`, import.meta.url), "utf8")), id);
const raw = new URL(`../../../.local/osm/${id}/`, import.meta.url), data = new URL("open-data/", raw);
const frame = localMetres(city.map.origin);
const boxes = city.map.fetch;
const within = (lon: number, lat: number): boolean => boxes.some(([s, w, n, e]) => lat >= s && lat <= n && lon >= w && lon <= e);
const bbox: [number, number, number, number] = [Math.min(...boxes.map((b) => b[1])), Math.min(...boxes.map((b) => b[0])),
  Math.max(...boxes.map((b) => b[3])), Math.max(...boxes.map((b) => b[2]))];

// What OpenStreetMap already maps wins: its buildings carry names, uses and the places the city anchors to.
const osm: OsmElement[] = [];
for (const file of (await readdir(raw)).filter((name) => /^tile-\d+\.json$/.test(name)))
  osm.push(...(JSON.parse(await readFile(new URL(file, raw), "utf8")) as { elements: OsmElement[] }).elements);
if (!osm.length) throw Error(`.local/osm/${id}/ holds no OpenStreetMap tiles: run city-map-fetch.ts ${id} first.`);
const toRing = (geometry: LatLon[]): Ring => geometry.map((g) => frame.to(g.lon, g.lat));
const osmBuildings = ringIndex(osm.filter((e) => e.tags?.["building"] && e.tags["building"] !== "no")
  .flatMap((e) => e.geometry ? [toRing(e.geometry)] : (e.members ?? []).filter((m) => m.role === "outer" && m.geometry).map((m) => toRing(m.geometry!))));
const osmTrees = nearIndex(osm.filter((e) => e.type === "node" && e.tags?.["natural"] === "tree").map((e) => frame.to(e.lon!, e.lat!)), 1.5);

async function download(url: string, file: string): Promise<URL> {
  await mkdir(data, { recursive: true });
  const target = new URL(file, data);
  if (existsSync(target)) return target;
  const name = new URL(url).pathname.split("/").at(-1)!, saved = new URL(name, data);
  if (!existsSync(saved)) {
    console.log("downloading", url);
    const response = await fetch(url, { headers: { "User-Agent": "noopolis-map-bake/1" } });
    if (!response.ok) throw Error(`${url}: ${response.status}`);
    await writeFile(saved, new Uint8Array(await response.arrayBuffer()));
  }
  if (name.endsWith(".zip")) execFileSync("unzip", ["-o", "-q", saved.pathname, "-d", data.pathname]);
  if (!existsSync(target)) throw Error(`${url} holds no ${file}.`);
  return target;
}

let nextId = -1;
for (const spec of city.map.imports ?? []) {
  const file = await download(spec.url, spec.file);
  // A city's blocks are read as they are by the overview (city-map-overview.ts).
  if (spec.kind === "blocks") continue;
  let elements: ImportedElement[];
  if (spec.kind === "buildings") {
    const shp = await readFile(file), dbf = await readFile(new URL(spec.file.replace(/\.shp$/, ".dbf"), data));
    const records = readPolygons(shp, dbf, bbox).filter((r) => r.rings[0]!.some(([lon, lat]) => within(lon, lat)));
    elements = importBuildings(records, spec, frame, osmBuildings, nextId);
    console.log(`buildings: ${records.length} volumes, ${elements.length} outlines not mapped by OpenStreetMap`);
  } else {
    elements = importTrees(csvRows(await readFile(file, "utf8")), spec, frame, within, osmTrees, nextId);
    console.log(`trees: ${elements.length} not mapped by OpenStreetMap`);
  }
  nextId -= 10_000_000;
  if (!city.map.pages) await writeFile(new URL(`import-${spec.kind}.json`, raw), JSON.stringify({ elements }));
  // A paged city's imports are too large for one file: each goes with the download box holding its first point, as
  // import-<kind>-<box>.json, which the paged bake reads beside that box's tile.
  else for (const [box, part] of byBox(elements)) await writeFile(new URL(`import-${spec.kind}-${box}.json`, raw), JSON.stringify({ elements: part }));
}

function byBox(elements: readonly ImportedElement[]): Map<number, ImportedElement[]> {
  const out = new Map<number, ImportedElement[]>();
  for (const element of elements) {
    const at = element.type === "node" ? element : element.type === "way" ? element.geometry[0] : element.members[0]?.geometry[0];
    const box = at ? boxes.findIndex(([s, w, n, e]) => at.lat >= s && at.lat <= n && at.lon >= w && at.lon <= e) : -1;
    if (box < 0) continue;
    const list = out.get(box);
    if (list) list.push(element);
    else out.set(box, [element]);
  }
  return out;
}
