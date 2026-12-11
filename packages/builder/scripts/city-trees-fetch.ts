// Downloads a city's open tree register (city.json `map.treeRegister`) once, in the boxes its city.json lists
// (`map.fetch`), into .local/trees/<id>/register.json (ignored by git). scripts/city-map-bake-trees.ts gives each baked
// map tree its species from it; nothing at run time reads the register.
//   node --conditions=noopolis-source packages/builder/scripts/city-trees-fetch.ts <id>
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { parseCityDefinition } from "@noopolis/model";
import type { RegisterTree } from "./city-map-bake-trees-core.ts";

interface Feature { geometry?: { coordinates?: number[] }; properties?: Record<string, unknown> }
interface Page { features?: Feature[]; _links?: { rel?: string; href?: string }[] }

const id = process.argv[2] ?? "";
const city = parseCityDefinition(JSON.parse(await readFile(new URL(`../../registry/cities/${id}/city.json`, import.meta.url), "utf8")), id);
const register = city.map.treeRegister;
if (!register) throw Error(`cities/${id} names no tree register (map.treeRegister).`);
const out = new URL(`../../../.local/trees/${id}/`, import.meta.url);

const text = (value: unknown): string => typeof value === "string" ? value : "";
const trees = new Map<number, RegisterTree>();
for (const [s, w, n, e] of city.map.fetch) {
  const polygon = `POLYGON((${w} ${s},${e} ${s},${e} ${n},${w} ${n},${w} ${s}))`;
  let url: string | undefined = `${register.url}?_format=geojson&_pageSize=5000&_fields=id,soortnaam,boomhoogteklasseActueel,jaarVanAanleg,geometrie` +
    `&geometrie[intersects]=${encodeURIComponent(polygon)}`;
  while (url) {
    const response = await fetch(url, { headers: { "User-Agent": "noopolis-map-bake/1", "Accept-Crs": "EPSG:4326" }, signal: AbortSignal.timeout(120_000) });
    if (!response.ok) throw Error(`${url}: ${response.status}`);
    const page = await response.json() as Page;
    for (const f of page.features ?? []) {
      const [lon, lat] = f.geometry?.coordinates ?? [], p = f.properties ?? {};
      if (typeof lon !== "number" || typeof lat !== "number" || typeof p["id"] !== "number") continue;
      const year = typeof p["jaarVanAanleg"] === "number" ? p["jaarVanAanleg"] : 0;
      trees.set(p["id"], { id: p["id"], lon, lat, species: text(p["soortnaam"]), height: text(p["boomhoogteklasseActueel"]), year });
    }
    url = page._links?.find((link) => link.rel === "next")?.href;
    process.stdout.write(`\r${trees.size} trees`);
  }
}
await mkdir(out, { recursive: true });
await writeFile(new URL("register.json", out), JSON.stringify([...trees.values()].sort((a, b) => a.id - b.id)));
console.log(`\n${trees.size} register trees in .local/trees/${id}/register.json`);
