// Works out each baked city's transit stop placements once and stores them in transit.json (`placedStops`),
// and refreshes ONLY `stopHash` in traffic.json (preserving all nodes, links, lanes, parking, signals, crossings).
//   node --conditions=noopolis-source packages/builder/scripts/city-transit-bake-stops.ts [city-id ...]
import { existsSync } from "node:fs";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { validateSociety, type Society } from "@noopolis/model";
import { registryDocument } from "../src/simulation/catalog/index.ts";
import { cityMap } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { RESIDENT_SCALE } from "../src/worlds/engines/street/layout/city-map-levels.ts";
import { cityMapScene } from "../src/worlds/engines/street/layout/city-map-scene.ts";
import { packBakedStops } from "../src/worlds/engines/street/layout/city-stop-baked.ts";
import { collectCityStopObstacles } from "../src/worlds/engines/street/layout/city-stop-obstacles.ts";
import { cityParkedCarObstacles, resolveRealTransitStops } from "../src/worlds/engines/street/layout/city-stop-real.ts";
import { stopObstaclesHash } from "../src/worlds/engines/street/layout/city-traffic-codec.ts";
import { resolveCityTransit } from "../src/worlds/engines/street/layout/city-transit-hubs.ts";

const citiesDir = new URL("../../registry/cities/", import.meta.url);

export async function bakeCityStops(id: string): Promise<void> {
  const fileUrl = new URL(`${id}/transit.json`, citiesDir);
  if (!existsSync(fileUrl)) return;
  let project: Society;
  try { project = validateSociety(registryDocument("society/" + id)); } catch { return; }
  const network = resolveCityTransit(project);
  if (!network) return;
  const map = cityMap(id);
  const parked = cityParkedCarObstacles(id);
  const solved = resolveRealTransitStops(map, network, RESIDENT_SCALE, false, true);
  const packed = packBakedStops(map, network, RESIDENT_SCALE, solved, parked);
  const text = await readFile(fileUrl, "utf8");
  const stripped = text.replace(/,\n {2}"placedStops": [^\n]+\n\}\n?$/, "\n}\n");
  const updated = stripped.replace(/\n\}\n?$/, `,\n  "placedStops": ${JSON.stringify(packed)}\n}\n`);
  JSON.parse(updated);
  await writeFile(fileUrl, updated);
  let hashNote = "";
  const trafficUrl = new URL(`${id}/traffic.json`, citiesDir);
  if (existsSync(trafficUrl)) {
    const trafficText = await readFile(trafficUrl, "utf8");
    const scene = cityMapScene(project, true, false);
    const nextHash = stopObstaclesHash(collectCityStopObstacles(scene));
    const replaced = trafficText.replace(/"stopHash":"[0-9a-f]+"/, `"stopHash":"${nextHash}"`);
    if (replaced !== trafficText) {
      JSON.parse(replaced);
      await writeFile(trafficUrl, replaced);
      hashNote = `, stopHash->${nextHash}`;
    }
  }
  console.log(`${id}: baked ${solved.stops.length} stops (${JSON.stringify(packed).length} bytes${hashNote})`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const ids = process.argv.slice(2);
  const targets = ids.length ? ids : (await readdir(citiesDir)).sort();
  for (const id of targets) await bakeCityStops(id);
}
