// Reattach species and heights to the exact positions retained by the map bake.
// Run after baking either Buenos Aires map, passing the city's Arbolado CSV.
// No building, placement, settlement or attribution is rewritten by this join.
import { readFile, readdir, writeFile } from "node:fs/promises";
import { cityProjection } from "@noopolis/model";
import { decodeRuns, treeCode, type CityMapFile } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { TREE_KINDS, treeKindOf } from "../src/worlds/engines/street/layout/city-tree-species.ts";
import { csvRows } from "./city-map-shapefile.ts";

const cities = new URL("../../registry/cities/", import.meta.url);
const file = process.argv[2];
if (!file) throw Error("Supply the Arbolado público lineal CSV from city.json.");
const { point } = cityProjection([-34.608, -58.421]);
const rows = new Map<string, [number, number]>();
for (const row of csvRows(await readFile(file, "utf8"))) {
  const pos = point([Number(row["lat"]), Number(row["long"])]).join(",");
  const height = Math.round(Number(row["altura_arbol"]));
  const kind = treeKindOf(row["nombre_cientifico"] ?? "");
  // Coincident records occur in the survey. Keep the first named specimen.
  if (!rows.has(pos) || rows.get(pos)?.[0] === TREE_KINDS.indexOf("unknown"))
    rows.set(pos, [TREE_KINDS.indexOf(kind), height > 0 && height <= 40 ? height : 0]);
}
const folder = new URL("buenos-aires/pages/", cities);
for (const files of [[new URL("buenos-aires-almagro/map.json", cities)], (await readdir(folder)).filter(f => f.endsWith(".json")).map(f => new URL(f, folder))]) {
  let total = 0, matched = 0, jacarandas = 0;
  for (const url of files) {
    const data = JSON.parse(await readFile(url, "utf8")) as CityMapFile | { map: CityMapFile };
    const map = "map" in data ? data.map : data;
    const trees = decodeRuns(map.trees).flat();
    if (!trees.length) continue;
    const kinds: number[] = [], heights: number[] = [];
    for (const at of trees) {
      const match = rows.get(at.join(","));
      total++;
      if (match) matched++;
      if (match && TREE_KINDS[match[0]] === "jacaranda") jacarandas++;
      kinds.push(match?.[0] ?? TREE_KINDS.indexOf("unknown"));
      heights.push(match?.[1] ?? 0);
    }
    map.treeSpecies = { names: [...TREE_KINDS], kind: treeCode(kinds), height: treeCode(heights) };
    await writeFile(url, JSON.stringify(data) + "\n");
  }
  console.log({ files: files.length, total, matched, jacarandas });
}
