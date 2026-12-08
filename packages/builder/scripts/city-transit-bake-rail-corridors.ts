// Bakes map-edge rail corridor lines from a city's `transport.trains` geometry into its registry `transit.json`.
// Run at authoring time only: `NODE_OPTIONS='--conditions=noopolis-source' pnpm exec tsx scripts/city-transit-bake-rail-corridors.ts <city-id>`
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cityTransitSpecs } from "../src/worlds/engines/street/layout/city-transit-hubs.ts";
import { encodeRun } from "../src/worlds/engines/street/layout/city-transit-format.ts";
import { cityMap } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { grandStation } from "../src/worlds/engines/street/layout/city-map-station.ts";
import { passingTrains } from "../src/worlds/engines/street/layout/city-map-trains.ts";
import { cityById } from "../src/worlds/engines/street/layout/city-registry.ts";

const quant = (n: number): number => Math.round(n * 10) / 10;

function samplePath(
  at: (distance: number) => { at: readonly [number, number, number] },
  length: number,
  step = 24,
): [number, number][] {
  const out: [number, number][] = [];
  for (let d = 0; d <= length; d += step) {
    const pose = at(d).at;
    out.push([quant(pose[0]), quant(pose[2])]);
  }
  const end = at(length).at;
  out.push([quant(end[0]), quant(end[2])]);
  const deduped: [number, number][] = [];
  for (const pt of out) {
    const prev = deduped.at(-1);
    if (!prev || prev[0] !== pt[0] || prev[1] !== pt[1]) deduped.push(pt);
  }
  return deduped;
}

function nearestAlong(
  at: (distance: number) => { at: readonly [number, number, number] },
  length: number,
  target: readonly [number, number],
): number {
  let best = 0, gap = Infinity;
  for (let d = 0; d <= length; d += 2) {
    const [x, , z] = at(d).at;
    const g = Math.hypot(x - target[0], z - target[1]);
    if (g < gap) [best, gap] = [d, g];
  }
  return best;
}

const cityId = process.argv[2];
if (!cityId) {
  console.error("Usage: city-transit-bake-rail-corridors.ts <city-id>");
  process.exit(1);
}

const specs = cityTransitSpecs(cityId).filter((spec) => spec.mode === "train");
if (!specs.length) {
  console.error(`No train line specs for ${cityId}`);
  process.exit(1);
}
if (!cityById(cityId).definition.transport.trains) {
  console.error(`${cityId} has no transport.trains corridor config`);
  process.exit(1);
}

const map = cityMap(cityId);
const corridors = passingTrains(map);
const station = map.buildings.find(grandStation);
const hubCentre = station?.centre ?? [0, 0] as const;

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const transitPath = path.join(repoRoot, "packages/registry/cities", cityId, "transit.json");
const transit = JSON.parse(readFileSync(transitPath, "utf8")) as { lines: Record<string, unknown>[] };
const have = new Set(transit.lines.map((line) => line.id));

for (const [index, spec] of specs.entries()) {
  if (have.has(spec.id)) continue;
  const corridor = corridors[index];
  if (!corridor) break;
  const length = corridor.path.length;
  const centraalAlong = nearestAlong((d) => corridor.path.atDistance(d), length, hubCentre);
  const start = corridor.path.atDistance(0).at;
  const end = corridor.path.atDistance(length).at;
  const centraal = corridor.path.atDistance(centraalAlong).at;
  const westEdge = index === 0 ? "ns-west-edge" : `${spec.id}-edge-west`;
  const eastEdge = `${spec.id}-edge-east`;
  const pathPts = samplePath((d) => corridor.path.atDistance(d), length);
  const encoded: number[] = [];
  encodeRun(pathPts, encoded);
  transit.lines.push({
    id: spec.id,
    ref: spec.ref,
    name: spec.name,
    mode: "train",
    colour: spec.colour,
    operator: spec.operator,
    stops: [
      { id: westEdge, name: `${spec.name} west`, at: [quant(start[0]), quant(start[2])], dwellSeconds: 1, edge: true },
      { id: "centraal-station", name: "Amsterdam Centraal", at: [quant(centraal[0]), quant(centraal[2])], dwellSeconds: spec.dwellSeconds ?? 45 },
      { id: eastEdge, name: `${spec.name} east`, at: [quant(end[0]), quant(end[2])], dwellSeconds: 1, edge: true },
    ],
    path: encoded,
    headway: spec.headway,
    dwellSeconds: spec.dwellSeconds,
    hours: spec.hours,
    speedKmh: spec.speedKmh,
    capacity: spec.capacity,
    vehicleModel: spec.vehicleModel,
  });
}

writeFileSync(transitPath, JSON.stringify(transit, null, 2) + "\n");
console.log(`Updated ${transitPath} (${specs.length} train specs, ${transit.lines.length} total lines)`);