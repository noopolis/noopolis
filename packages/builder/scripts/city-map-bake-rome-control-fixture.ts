// Writes the control fixture the Rome base-city test compares against, from the baked map of the commit before a
// district was added (git show 7c1d9dfce:packages/registry/cities/rome/map.json > base-map.json):
//   node --conditions=noopolis-source packages/builder/scripts/city-map-bake-rome-control-fixture.ts base-map.json
import { readFile, writeFile } from "node:fs/promises";
import type { CityMapFile } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { romeBaseControl, supersededBuildings } from "../src/worlds/engines/street/layout/rome-base-control.ts";

const baseFile = JSON.parse(await readFile(process.argv[2] ?? "", "utf8")) as CityMapFile;
const current = JSON.parse(await readFile(new URL("../../registry/cities/rome/map.json", import.meta.url), "utf8")) as CityMapFile;
const control = romeBaseControl(baseFile, supersededBuildings(current));
const target = new URL("../src/worlds/engines/street/layout/rome-base-control.json", import.meta.url);
await writeFile(target, JSON.stringify(control) + "\n");
console.log(`wrote ${control.layout.length} chunk digests, ${control.superseded.length} superseded`);
