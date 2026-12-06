// Works out what settling a city's baked map's buildings changes (city-map-settle.ts in the layout) and keeps it
// beside the map, packages/registry/cities/<id>/settled.json, so decoding applies it instead of settling them on
// every page and worker. city-map-bake.ts runs it after writing the map; run it alone after changing how maps settle:
//   node --conditions=noopolis-source packages/builder/scripts/city-map-settle.ts <id>
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import type { CityMapFile } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { cityMapSettlement } from "../src/worlds/engines/street/layout/city-map-settled-bake.ts";

/** Reads the city's baked map from disk (the bake has just written it) and writes its settlement beside it. */
export async function settle(id: string): Promise<void> {
  const folder = new URL(`../../registry/cities/${id}/`, import.meta.url);
  const map = JSON.parse(await readFile(new URL("map.json", folder), "utf8")) as CityMapFile;
  const settled = cityMapSettlement(id, { map, settled: { buildings: -1, ringData: -1, changes: [] } });
  await writeFile(new URL("settled.json", folder), JSON.stringify(settled) + "\n");
  console.log(`settled ${settled.changes.length} of ${settled.buildings} buildings`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await settle(process.argv[2] ?? "");
