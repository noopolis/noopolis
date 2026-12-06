// Downloads a city's OpenStreetMap extract once, in the boxes its city.json lists (`map.fetch`), into .local/osm/<id>/
// (ignored by git). scripts/city-map-bake.ts turns it into the shipped map; nothing at run time reads OpenStreetMap.
//   node packages/builder/scripts/city-map-fetch.ts <id>
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { parseCityDefinition } from "@noopolis/model";

const id = process.argv[2] ?? "";
const city = parseCityDefinition(JSON.parse(await readFile(new URL(`../../registry/cities/${id}/city.json`, import.meta.url), "utf8")), id);
const out = new URL(`../../../.local/osm/${id}/`, import.meta.url);
const mirrors = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
];
// South, west, north, east of each box; the bake clips to the city's outline.
const tiles = city.map.fetch;

const query = (box: string): string => `[out:json][timeout:180];
( way(${box}); relation["type"="multipolygon"](${box}); node["natural"="tree"](${box}); node["railway"](${box});
  node["public_transport"](${box}); node["highway"~"^(bus_stop|street_lamp|crossing|traffic_signals)$"](${box});
  node["amenity"~"^(ferry_terminal|bench|bicycle_parking|waste_basket)$"](${box}); node["barrier"="bollard"](${box}); );
out geom qt;`;

async function download(box: string): Promise<string> {
  for (let attempt = 0; attempt < 6; attempt++)
    for (const mirror of mirrors) {
      const response = await fetch(mirror, { method: "POST", headers: { "User-Agent": "map-bake/1" },
        body: new URLSearchParams({ data: query(box) }) }).catch(() => null);
      const text = response?.ok ? await response.text() : "";
      if (text.startsWith("{")) return text;
      await new Promise((resolve) => { setTimeout(resolve, 6_000 * (attempt + 1)); });
    }
  throw new Error("Overpass gave no answer for " + box);
}

await mkdir(out, { recursive: true });
for (const [index, tile] of tiles.entries()) {
  const file = new URL(`tile-${index}.json`, out);
  if (existsSync(file)) {
    console.log("tile", index, "cached");
    continue;
  }
  await writeFile(file, await download(tile.join(",")));
  console.log("tile", index, "saved");
  await new Promise((resolve) => { setTimeout(resolve, 2_000); });
}
