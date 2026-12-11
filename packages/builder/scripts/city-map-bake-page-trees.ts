import { readFile, readdir, writeFile } from "node:fs/promises";
import { cityProjection, parseCityDefinition } from "@noopolis/model";
import { decodeRuns, treeCode } from "../src/worlds/engines/street/layout/city-map-format.ts";
import type { CityMapFiles } from "../src/worlds/engines/street/layout/city-map-settled.ts";
import { TREE_KINDS, treeKindOf, type TreeKind } from "../src/worlds/engines/street/layout/city-tree-species.ts";
import { csvRows } from "./city-map-shapefile.ts";

const [id, csv, heightColumn, ...selected] = process.argv.slice(2);
if (!id || !csv || !heightColumn) throw Error("Expected city id, census CSV path, height column and optional page keys");
const folder = new URL(`../../registry/cities/${id}/`, import.meta.url);
const city = parseCityDefinition(JSON.parse(await readFile(new URL("city.json", folder), "utf8")), id);
const spec = city.map.imports?.find(source => source.kind === "trees");
if (!spec?.species) throw Error("Expected a city with a street tree census");
const projection = cityProjection(city.map.origin);
const census = new Map<string, { kind: TreeKind; height: number }>();
for (const row of csvRows(await readFile(csv, "utf8"))) {
  const lat = Number(row[spec.lat]), lon = Number(row[spec.lon]);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
  const key = projection.point([lat, lon]).join(",");
  const kind = treeKindOf(row[spec.species] ?? ""), height = Math.round(Number(row[heightColumn]));
  const previous = census.get(key);
  if (!previous) census.set(key, { kind, height: height > 0 && height <= 45 ? height : 0 });
  else {
    if (previous.kind !== kind) previous.kind = "unknown";
    if (previous.height !== height) previous.height = 0;
  }
}
const pages = city.map.pages ? new URL("pages/", folder) : folder;
const counts = new Map<TreeKind, number>();
for (const file of city.map.pages ? await readdir(pages) : ["map.json"]) {
  if (!file.endsWith(".json") || selected.length && !selected.includes(file.slice(0, -5))) continue;
  const target = new URL(file, pages);
  const page = JSON.parse(await readFile(target, "utf8")) as CityMapFiles | CityMapFiles["map"];
  const map = "map" in page ? page.map : page;
  if (!map.attribution.includes(spec.attribution)) throw Error("Missing attribution on " + file);
  const trees = decodeRuns(map.trees).flat().map(point => census.get(point.join(",")));
  if (!trees.length) continue;
  const codes = trees.map(tree => {
    const kind = tree?.kind ?? "unknown";
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
    return TREE_KINDS.indexOf(kind);
  });
  map.treeSpecies = { names: [...TREE_KINDS], kind: treeCode(codes), height: treeCode(trees.map(tree => tree?.height ?? 0)) };
  const data = JSON.stringify(page) + "\n";
  if (Buffer.byteLength(data) > (city.map.pages?.maxBytes ?? city.map.maxBytes)) throw Error("Page too large: " + file);
  await writeFile(target, data);
}
console.log(Object.fromEntries(counts));
