// Precomputes each real city's road traffic plan (packages/registry/cities/<id>/traffic.json)
// from its baked map, settlement, and reference transit stop obstacles so browser sessions skip
// building the road graph at cold load.
// The reference society is society/<id>, else the first society laid out on the city's layout (Almagro's scenes).
//   node --conditions=noopolis-source packages/builder/scripts/city-traffic-bake.ts [id|all]
import { writeFile } from "node:fs/promises";
import { registryEntries } from "#registry";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../src/simulation/catalog/index.ts";
import { cityMap } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { cityMapScene } from "../src/worlds/engines/street/layout/city-map-scene.ts";
import { computeCityRoadTrafficPlan } from "../src/worlds/engines/street/layout/city-map-traffic.ts";
import { cityById, cityIds } from "../src/worlds/engines/street/layout/city-registry.ts";
import { collectCityStopObstacles } from "../src/worlds/engines/street/layout/city-stop-obstacles.ts";
import { packBakedTraffic } from "../src/worlds/engines/street/layout/city-traffic-codec.ts";

const arg = process.argv[2] ?? "all";
const targets = arg === "all" ? cityIds() : [arg];

for (const id of targets) {
  const t0 = performance.now();
  const city = cityById(id);
  const map = cityMap(id);
  const own = registryEntries.find((e) => e.kind === "society" && e.slug === id)
    ?? registryEntries.find((e) => e.kind === "society" && e.layout === "layout/" + city.definition.layout);
  if (!own) throw Error(`No society runs on ${id}'s layout.`);
  const project = validateSociety(registryDocument(`society/${own.slug}`));
  const scene = cityMapScene(project);
  const stops = collectCityStopObstacles(scene);
  const scale = scene.residentScale ?? 0.7;
  const plan = computeCityRoadTrafficPlan(map, city, undefined, [], stops, scale);
  if (!plan) throw Error(`No road traffic plan produced for ${id}`);
  const baked = packBakedTraffic(map, plan, stops, scale);
  const out = new URL(`../../registry/cities/${id}/traffic.json`, import.meta.url);
  const json = JSON.stringify(baked) + "\n";
  await writeFile(out, json);
  console.log(
    `${id}: ${plan.nodes.length} nodes, ${plan.links.length} links, ` +
    `${plan.parking.length} parking, ${plan.depots.length} depots, ${plan.taxiRanks.length} ranks, ` +
    `${plan.signals.length} signals, ${plan.crossings.length} crossings, ` +
    `${(json.length / 1024).toFixed(1)} KB (${(performance.now() - t0).toFixed(0)} ms)`,
  );
}
