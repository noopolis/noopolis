// Downloads the OpenStreetMap extract of Amsterdam's old centre once, in tiles, into .local/osm/ (ignored by git).
// scripts/amsterdam-map-bake.ts turns it into the shipped map; nothing at run time reads OpenStreetMap.
//   node packages/builder/scripts/amsterdam-map-fetch.ts
import { mkdir, writeFile } from "node:fs/promises";

const out = new URL("../../../.local/osm/", import.meta.url);
const mirrors = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter"];
// South, west, north, east of each tile; the bake clips to the Singelgracht.
const tiles: [number, number, number, number][] = [
  [52.3550, 4.8720, 52.3625, 4.9000], [52.3625, 4.8720, 52.3700, 4.9000],
  [52.3700, 4.8720, 52.3850, 4.9000], [52.3550, 4.9000, 52.3700, 4.9280], [52.3700, 4.9000, 52.3850, 4.9280],
];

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
      await new Promise((resolve) => { setTimeout(resolve, 10_000); });
    }
  throw new Error("Overpass gave no answer for " + box);
}

await mkdir(out, { recursive: true });
for (const [index, tile] of tiles.entries()) {
  await writeFile(new URL(`tile-${index}.json`, out), await download(tile.join(",")));
  console.log("tile", index, "saved");
}
