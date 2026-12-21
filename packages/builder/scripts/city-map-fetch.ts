// Downloads a city's OpenStreetMap extract once, in the boxes its city.json lists (`map.fetch`), into .local/osm/<id>/
// (ignored by git). scripts/city-map-bake.ts turns it into the shipped map; nothing at run time reads OpenStreetMap.
//   node packages/builder/scripts/city-map-fetch.ts <id>
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { parseCityDefinition } from "@noopolis/model";

interface LatLon { lat: number; lon: number }
interface RawMember { type: string; ref: number; role: string; geometry?: LatLon[] }
interface RawElement {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  nodes?: number[];
  geometry?: LatLon[];
  members?: RawMember[];
  tags?: Record<string, string>;
}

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
  node["amenity"~"^(ferry_terminal|bench|bicycle_parking|waste_basket)$"](${box}); node["barrier"="bollard"](${box});
  node["shop"](${box}); node["amenity"~"^(cafe|restaurant|bar|pub|fast_food|ice_cream|pharmacy)$"](${box}); );
out geom qt;`;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms); });

function validOverpassJson(text: string): boolean {
  if (!text.trimStart().startsWith("{")) return false;
  try {
    const parsed = JSON.parse(text) as { elements?: unknown[]; remark?: string };
    return Array.isArray(parsed.elements) && !parsed.remark?.includes("runtime error");
  } catch {
    return false;
  }
}

async function fetchOverpass(box: string, index: number): Promise<string | null> {
  for (const mirror of mirrors) {
    const response = await fetch(mirror, {
      method: "POST",
      headers: { "User-Agent": "noopolis-map-bake/1", Accept: "application/json" },
      body: new URLSearchParams({ data: query(box) }),
      signal: AbortSignal.timeout(60_000),
    }).catch(() => null);
    const text = response?.ok ? await response.text().catch(() => "") : "";
    if (validOverpassJson(text)) return text;
    console.warn(`tile ${index} overpass ${new URL(mirror).host}: ${response?.status ?? "network"}`);
  }
  return null;
}

// Fallback when public Overpass mirrors are overloaded: OpenStreetMap's own map.json API, splitting a box in half
// if it exceeds the 50,000-node limit, then attaching Overpass-style `geometry` arrays to ways and multipolygons.
async function fetchOsmBox(s: number, w: number, n: number, e: number, depth = 0): Promise<RawElement[]> {
  const url = `https://api.openstreetmap.org/api/0.6/map.json?bbox=${w},${s},${e},${n}`;
  for (let attempt = 0; attempt < 4; attempt++) {
    const response = await fetch(url, {
      headers: { "User-Agent": "noopolis-map-bake/1", Accept: "application/json" },
      signal: AbortSignal.timeout(90_000),
    }).catch(() => null);
    if (response?.ok) {
      const parsed = await response.json() as { elements?: RawElement[] };
      return parsed.elements ?? [];
    }
    if (response?.status === 400 && depth < 3) {
      const midLat = (s + n) / 2, midLon = (w + e) / 2;
      const parts: RawElement[] = [];
      for (const [cs, cw, cn, ce] of [
        [s, w, midLat, midLon], [s, midLon, midLat, e],
        [midLat, w, n, midLon], [midLat, midLon, n, e],
      ] as const) {
        await sleep(1_000);
        parts.push(...await fetchOsmBox(cs, cw, cn, ce, depth + 1));
      }
      return parts;
    }
    console.warn(`osm api attempt ${attempt + 1} (${s},${w},${n},${e}): ${response?.status ?? "network"}`);
    await sleep(5_000 * (attempt + 1));
  }
  throw new Error(`OSM API gave no answer for ${s},${w},${n},${e}`);
}

const keepNode = (t?: Record<string, string>): boolean => !!t && (
  t["natural"] === "tree" || "railway" in t || "public_transport" in t || t["barrier"] === "bollard"
  || /^(bus_stop|street_lamp|crossing|traffic_signals)$/.test(t["highway"] ?? "")
  || /^(ferry_terminal|bench|bicycle_parking|waste_basket|cafe|restaurant|bar|pub|fast_food|ice_cream|pharmacy)$/.test(t["amenity"] ?? "")
  || "shop" in t
);

function hydrateElements(raw: readonly RawElement[]): RawElement[] {
  const nodeCoords = new Map<number, LatLon>();
  const wayGeom = new Map<number, LatLon[]>();
  const dedup = new Map<string, RawElement>();
  for (const el of raw) {
    if (el.type === "node" && el.lat !== undefined && el.lon !== undefined) nodeCoords.set(el.id, { lat: el.lat, lon: el.lon });
    dedup.set(el.type + el.id, el);
  }
  const out: RawElement[] = [];
  for (const el of dedup.values()) {
    if (el.type === "way") {
      const geometry = el.geometry ?? (el.nodes ?? []).map((nid) => nodeCoords.get(nid)).filter((p): p is LatLon => !!p);
      wayGeom.set(el.id, geometry);
      out.push({ ...el, geometry });
    }
  }
  for (const el of dedup.values()) {
    if (el.type === "node" && keepNode(el.tags)) out.push(el);
    else if (el.type === "relation" && el.tags?.["type"] === "multipolygon") {
      const members = (el.members ?? []).map((m): RawMember => {
        const geom = m.type === "way" && !m.geometry ? wayGeom.get(m.ref) : undefined;
        return geom ? { ...m, geometry: geom } : m;
      });
      out.push({ ...el, members });
    }
  }
  return out;
}

await mkdir(out, { recursive: true });
const osmFallbackTiles: { index: number; elements: RawElement[] }[] = [];
for (const [index, tile] of tiles.entries()) {
  const file = new URL(`tile-${index}.json`, out);
  if (existsSync(file)) {
    const existing = await readFile(file, "utf8").catch(() => "");
    if (validOverpassJson(existing)) {
      console.log("tile", index, "cached");
      continue;
    }
  }
  const overpass = await fetchOverpass(tile.join(","), index);
  if (overpass) {
    await writeFile(file, overpass);
    console.log("tile", index, "saved (overpass)");
    if (index + 1 < tiles.length) await sleep(3_000);
    continue;
  }
  const [s, w, n, e] = tile;
  const elements = await fetchOsmBox(s, w, n, e);
  osmFallbackTiles.push({ index, elements });
  console.log("tile", index, "fetched (osm api,", elements.length, "raw elements)");
  if (index + 1 < tiles.length) await sleep(1_500);
}

// Hydrate across all OSM fallback tiles together so multipolygons spanning tile borders keep every way's geometry.
if (osmFallbackTiles.length) {
  const allRaw = osmFallbackTiles.flatMap((t) => t.elements);
  const allHydrated = hydrateElements(allRaw);
  const byKey = new Map(allHydrated.map((e) => [e.type + e.id, e]));
  for (const { index, elements } of osmFallbackTiles) {
    const tileKeys = new Set(elements.map((e) => e.type + e.id));
    const subset = [...tileKeys].map((k) => byKey.get(k)).filter((e): e is RawElement => !!e);
    await writeFile(new URL(`tile-${index}.json`, out), JSON.stringify({ elements: subset }));
    console.log("tile", index, "saved (osm api,", subset.length, "elements)");
  }
}
