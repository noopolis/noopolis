// Bakes OpenStreetMap route relations downloaded in .local/osm/<id>/transit.json (scripts/city-transit-fetch.ts)
// into packages/registry/cities/<id>/transit.json. Every rule is general: clipped to map.json's outline, stops
// ordered along the real relation, track/road polylines stitched and simplified on the relation's own OSM ways.
//   node --conditions=noopolis-source packages/builder/scripts/city-transit-bake.ts <id>
import { readFile, writeFile } from "node:fs/promises";
import { parseCityDefinition } from "@noopolis/model";
import type { CityMapFile } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { bakeCityTransit } from "./city-transit-bake-core.ts";
import { CITY_TIMETABLES, CITY_TRANSIT_OPTIONS } from "./city-transit-timetables.ts";
import type { RawElement } from "./city-transit-trace.ts";

const id = process.argv[2] ?? "";
if (!id) throw Error("Usage: node --conditions=noopolis-source packages/builder/scripts/city-transit-bake.ts <city-id>");

const timetables = CITY_TIMETABLES[id];
if (!timetables?.length) throw Error(`No transit timetable definitions found for city ${id}.`);

const folder = new URL(`../../registry/cities/${id}/`, import.meta.url);
const city = parseCityDefinition(JSON.parse(await readFile(new URL("city.json", folder), "utf8")), id);
const mapFile = JSON.parse(await readFile(new URL("map.json", folder), "utf8")) as CityMapFile;
const raw = JSON.parse(await readFile(new URL(`../../../.local/osm/${id}/transit.json`, import.meta.url), "utf8")) as {
  elements: RawElement[];
};

const output = bakeCityTransit({
  id,
  origin: city.map.origin,
  mapFile,
  elements: raw.elements,
  timetables,
  options: CITY_TRANSIT_OPTIONS[id],
});

const json = JSON.stringify(output, null, 2) + "\n";
await writeFile(new URL("transit.json", folder), json);

// Sync the lightweight line metadata (without stops or polylines; those live in transit.json) into
// city.json's `transport.lines` while preserving the file's existing formatting and compact arrays.
const cityJsonUrl = new URL("city.json", folder);
const cityRawText = await readFile(cityJsonUrl, "utf8");
const cityRaw = JSON.parse(cityRawText) as Record<string, unknown>;
const transportRaw = (cityRaw["transport"] ?? {}) as Record<string, unknown>;
const syncedLines = output.lines.map((line) => ({
  id: line.id,
  name: line.name,
  ref: line.ref,
  mode: line.mode,
  colour: line.colour,
  ...(line.operator ? { operator: line.operator } : {}),
  headway: line.headway,
  dwellSeconds: line.dwellSeconds,
  hours: line.hours,
  speedKmh: line.speedKmh,
  vehicleModel: line.vehicleModel,
  capacity: line.capacity,
  ...(line.underground ? { underground: true } : {}),
}));
transportRaw["lines"] = syncedLines;
cityRaw["transport"] = transportRaw;
parseCityDefinition(cityRaw, id);
const linesBlock = JSON.stringify(syncedLines, null, 2)
  .split("\n")
  .map((l, i) => (i === 0 ? l : `    ${l}`))
  .join("\n");
const updatedCityText = /"lines": \[[\s\S]*?\n {4}\]/.test(cityRawText)
  ? cityRawText.replace(/"lines": \[[\s\S]*?\n {4}\]/, `"lines": ${linesBlock}`)
  : cityRawText.replace(/("transport": \{[\s\S]*?)\n {2}\}/, `$1,\n    "lines": ${linesBlock}\n  }`);
parseCityDefinition(JSON.parse(updatedCityText), id);
await writeFile(cityJsonUrl, updatedCityText);

console.log(`${id}: baked ${output.lines.length} lines, ${output.entrances?.length ?? 0} entrances (${(json.length / 1024).toFixed(1)} KB)`);
for (const line of output.lines) {
  const tag = line.underground ? "underground" : line.layers ? `mixed[${Math.min(...line.layers)}..${Math.max(...line.layers)}]` : "surface";
  console.log(`  ${line.id.padEnd(10)} ${line.mode.padEnd(7)} ${line.colour} ${tag.padEnd(12)} stops=${line.stops.length} (${line.stops.map((s) => s.name).join(" -> ")})`);
}
