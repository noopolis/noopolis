// Works out each baked city's transit stop placements once and stores them in transit.json (`placedStops`),
// so opening a city skips runtime bus/tram sweep and stop placement solving.
//   node --conditions=noopolis-source packages/builder/scripts/city-transit-bake-stops.ts [city-id ...]
import { existsSync } from "node:fs";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import type { Society } from "@noopolis/model";
import { registryDocument } from "../src/simulation/catalog/index.ts";
import { cityMap } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { RESIDENT_SCALE } from "../src/worlds/engines/street/layout/city-map-levels.ts";
import { packBakedStops } from "../src/worlds/engines/street/layout/city-stop-baked.ts";
import { resolveRealTransitStops } from "../src/worlds/engines/street/layout/city-stop-real.ts";
import { resolveCityTransit } from "../src/worlds/engines/street/layout/city-transit-hubs.ts";

const citiesDir = new URL("../../registry/cities/", import.meta.url);

export async function bakeCityStops(id: string): Promise<void> {
  const fileUrl = new URL(`${id}/transit.json`, citiesDir);
  if (!existsSync(fileUrl)) return;
  let project: Society;
  try { project = registryDocument("society/" + id); } catch { return; }
  const network = resolveCityTransit(project);
  if (!network) return;
  const map = cityMap(id);
  const solved = resolveRealTransitStops(map, network, RESIDENT_SCALE, false, true);
  const packed = packBakedStops(map, network, RESIDENT_SCALE, solved);
  const text = await readFile(fileUrl, "utf8");
  const stripped = text.replace(/,\n {2}"placedStops": [^\n]+\n\}\n?$/, "\n}\n");
  const updated = stripped.replace(/\n\}\n?$/, `,\n  "placedStops": ${JSON.stringify(packed)}\n}\n`);
  JSON.parse(updated);
  await writeFile(fileUrl, updated);
  console.log(`${id}: baked ${solved.stops.length} stops (${JSON.stringify(packed).length} bytes)`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const ids = process.argv.slice(2);
  const targets = ids.length ? ids : (await readdir(citiesDir)).sort();
  for (const id of targets) await bakeCityStops(id);
}
