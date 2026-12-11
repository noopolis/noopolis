// Bakes a paged city (city.json `map.pages`, docs/cities.md "Paged cities"): its extent cut into square pages of
// `size` units on a grid from the extent's near left corner, each baked by the same rules as a whole city's map
// (city-map-bake-core.ts) from the download boxes and open-data imports that overlap it, into
// packages/registry/cities/<id>/pages/<column>-<row>.json. city-map-settle-pages.ts then settles them as one city and
// city-map-overview.ts writes the overview from them.
//   node --max-old-space-size=16000 --conditions=noopolis-source packages/builder/scripts/city-map-bake-pages.ts <id> [column-row ...]
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { cityProjection, parseCityAreas, parseCityDefinition } from "@noopolis/model";
import { pageGrid, pageKey } from "../src/worlds/engines/street/layout/city-pages.ts";
import { bakeMapFile } from "./city-map-bake-core.ts";
import { readElements, type Element, type LatLon } from "./city-map-bake-elements.ts";
import { clipPolygonPieces, signedArea, type P } from "./city-map-geometry.ts";

const id = process.argv[2] ?? "";
const only = new Set(process.argv.slice(3));
const folder = new URL(`../../registry/cities/${id}/`, import.meta.url);
const city = parseCityDefinition(JSON.parse(await readFile(new URL("city.json", folder), "utf8")), id);
if (!city.map.pages) throw Error(`cities/${id} is not paged: bake it with city-map-bake.ts.`);
const areas = parseCityAreas(JSON.parse(await readFile(new URL("areas.geo.json", folder), "utf8")));
const raw = new URL(`../../../.local/osm/${id}/`, import.meta.url);
const proj = cityProjection(city.map.origin);
const project = (g: LatLon): P => proj.project(g.lat, g.lon);

const extent = areas.features.find((f) => f.properties.role === "extent");
if (extent?.geometry.type !== "Polygon") throw Error(`cities/${id} has no extent polygon.`);
const ring = (extent.geometry.coordinates[0] ?? []).slice(0, -1).map(([lon, lat]) => proj.project(lat, lon));
const outline = signedArea(ring) > 0 ? ring : [...ring].reverse();
const grid = pageGrid(outline, city.map.pages.size);

// Each download box in scene units, with the files that hold it: its OpenStreetMap tile and its share of the imports.
const names = await readdir(raw);
const boxes = city.map.fetch.map(([s, w, n, e], index) => {
  const [x0, z0] = proj.project(n, w), [x1, z1] = proj.project(s, e);
  const files = names.filter((name) => name === `tile-${index}.json` || new RegExp(`^import-[a-z]+-${index}\\.json$`).test(name));
  return { box: [x0, x1, z0, z1] as const, files: files.map((name) => new URL(name, raw)) };
});
const cache = new Map<string, Element[]>();
async function elementsIn(l: number, r: number, n: number, f: number): Promise<Element[]> {
  const files = boxes.filter(({ box }) => box[0] <= r && box[1] >= l && box[2] <= f && box[3] >= n).flatMap((each) => each.files);
  const merged = new Map<string, Element>();
  for (const file of files) {
    let list = cache.get(file.href);
    if (!list) cache.set(file.href, (list = [...(await readElements([file])).values()]));
    for (const element of list) {
      const key = element.type + element.id, prev = merged.get(key);
      if (!prev || (element.members?.filter((m) => m.geometry?.length).length ?? 0) > (prev.members?.filter((m) => m.geometry?.length).length ?? 0))
        merged.set(key, element);
    }
  }
  // Pages go row by row: a file no later page reaches is let go.
  for (const key of cache.keys()) if (!files.some((file) => file.href === key) && boxes.find((b) => b.files.some((file) => file.href === key))!.box[3] < n) cache.delete(key);
  return [...merged.values()];
}

await mkdir(new URL("pages/", folder), { recursive: true });
let total = 0, written = 0;
for (let row = 0; row < grid.rows; row++)
  for (let column = 0; column < grid.columns; column++) {
    const key = pageKey(column, row);
    if (only.size && !only.has(key)) continue;
    const l = grid.left + column * grid.size, n = grid.near + row * grid.size, r = l + grid.size, f = n + grid.size;
    const square: P[] = [[l, n], [r, n], [r, f], [l, f]];
    const pieces = clipPolygonPieces(outline, square).filter((piece) => Math.abs(signedArea(piece)) > 1);
    if (!pieces.length) continue;
    // The largest piece of the city in the square: a sliver of the boundary beside it is left to its neighbour.
    const land = pieces.reduce((a, b) => Math.abs(signedArea(b)) > Math.abs(signedArea(a)) ? b : a);
    const all = await elementsIn(l, r, n, f);
    const { file, counts } = bakeMapFile(city, all, signedArea(land) > 0 ? land : [...land].reverse(), project, { bounds: [l, r, n, f], dense: true });
    // Settled with its neighbours by city-map-settle-pages.ts.
    const settled = { buildings: file.buildings.use.length, ringData: file.buildings.rings.length, changes: [] };
    const json = JSON.stringify({ map: file, settled });
    if (json.length > city.map.pages.maxBytes) console.warn(`page ${key}: ${json.length} bytes over ${city.map.pages.maxBytes}`);
    await writeFile(new URL(`pages/${key}.json`, folder), json + "\n");
    total += json.length;
    written++;
    console.log(`page ${key}: buildings ${counts.buildings}, ways ${file.ways.kind.length}, trees ${counts.trees}, ` +
      `${(json.length / 1e3).toFixed(0)} kB`);
  }
console.log(`${written} pages, ${(total / 1e6).toFixed(1)} MB; now settle them (city-map-settle-pages.ts)`
  + (existsSync(new URL("overview.json", folder)) ? " and rewrite the overview" : ""));
