// Downloads a city's open tree register (city.json `map.treeRegister`) once, in the boxes its city.json lists
// (`map.fetch`), into .local/trees/<id>/register.json (ignored by git). scripts/city-map-bake-trees.ts gives each baked
// map tree its species from it; nothing at run time reads the register.
//   node --conditions=noopolis-source packages/builder/scripts/city-trees-fetch.ts <id>
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { parseCityDefinition } from "@noopolis/model";
import { registerPage, type RegisterFormat } from "./city-map-bake-trees-format.ts";
import type { RegisterTree } from "./city-map-bake-trees-core.ts";

const id = process.argv[2] ?? "";
const city = parseCityDefinition(JSON.parse(await readFile(new URL(`../../registry/cities/${id}/city.json`, import.meta.url), "utf8")), id);
const register = city.map.treeRegister;
if (!register) throw Error(`cities/${id} names no tree register (map.treeRegister).`);
const out = new URL(`../../../.local/trees/${id}/`, import.meta.url);
const format: RegisterFormat = register.format ?? "dso";

// The first page of a box in a layer: a DSO API filters by a polygon, a WFS by a lon/lat box.
function firstPage(box: readonly number[], layer: string): string {
  const [s, w, n, e] = box;
  if (format === "wfs") return `${register!.url}?SERVICE=WFS&REQUEST=GetFeature&VERSION=2.0.0&TYPENAMES=${encodeURIComponent(layer)}` +
    `&OUTPUTFORMAT=application/json&SRSNAME=EPSG:4326&COUNT=5000&BBOX=${w},${s},${e},${n},EPSG:4326`;
  const polygon = `POLYGON((${w} ${s},${e} ${s},${e} ${n},${w} ${n},${w} ${s}))`;
  return `${register!.url}?_format=geojson&_pageSize=5000&_fields=id,soortnaam,boomhoogteklasseActueel,jaarVanAanleg,geometrie` +
    `&geometrie[intersects]=${encodeURIComponent(polygon)}`;
}

const trees = new Map<string, RegisterTree>();
for (const layer of register.layers ?? [""]) for (const box of city.map.fetch) {
  let url: string | undefined = firstPage(box, layer);
  while (url) {
    const response = await fetch(url, { headers: { "User-Agent": "noopolis-map-bake/1", "Accept-Crs": "EPSG:4326" }, signal: AbortSignal.timeout(120_000) });
    if (!response.ok) throw Error(`${url}: ${response.status}`);
    const page = registerPage(format, await response.json());
    for (const tree of page.trees) trees.set(String(tree.id), tree);
    url = page.next;
    process.stdout.write(`\r${trees.size} trees`);
  }
}
await mkdir(out, { recursive: true });
await writeFile(new URL("register.json", out), JSON.stringify([...trees.values()].sort((a, b) => String(a.id).localeCompare(String(b.id)))));
console.log(`\n${trees.size} register trees in .local/trees/${id}/register.json`);
