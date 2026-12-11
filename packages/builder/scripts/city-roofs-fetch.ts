// Downloads a city's 3D building model (city.json `map.roofModel`, the 3D BAG) once into .local/3dbag/<id>/ (ignored by
// git): the CityJSON tiles that cover the baked map's outline, checked against the index's checksums, and the mapped
// buildings that carry the model's id tag (`ref:bag`), so the roof bake matches by id before it falls back to overlap.
// scripts/city-map-bake-roofs.ts turns them into the map's roofs; nothing at run time reads the 3D BAG.
//   node --conditions=noopolis-source packages/builder/scripts/city-roofs-fetch.ts <id>
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { get as httpsGet } from "node:https";
import { cityProjection, parseCityDefinition } from "@noopolis/model";
import { decodeRuns, type CityMapFile } from "../src/worlds/engines/street/layout/city-map-format.ts";

interface TileFeature { properties: { tile_id: string; cj_download: string; cj_sha256: string } }

const id = process.argv[2] ?? "";
const folder = new URL(`../../registry/cities/${id}/`, import.meta.url);
const city = parseCityDefinition(JSON.parse(await readFile(new URL("city.json", folder), "utf8")), id);
const model = city.map.roofModel;
if (!model) throw Error(`cities/${id} names no roof model (map.roofModel).`);
const out = new URL(`../../../.local/3dbag/${id}/`, import.meta.url);
const headers = { "User-Agent": "noopolis-map-bake/1" };

// The baked outline's box in latitude and longitude: south, west, north, east.
const map = JSON.parse(await readFile(new URL("map.json", folder), "utf8")) as CityMapFile;
const { unproject } = cityProjection(city.map.origin);
const corners = (decodeRuns(map.outline)[0] ?? []).map(([x, z]) => unproject(x, z));
const box = [Math.min(...corners.map((c) => c[0])), Math.min(...corners.map((c) => c[1])),
  Math.max(...corners.map((c) => c[0])), Math.max(...corners.map((c) => c[1]))] as const;

async function get(url: string): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(300_000) }).catch(() => null);
    if (response?.ok) return response;
    if (attempt === 3) throw Error(`${url}: ${response?.status ?? "network"}`);
  }
}

// The bytes as served: the tiles are gzip files the server also marks gzip-encoded, which fetch would undo.
const raw = (url: string): Promise<Uint8Array> => new Promise((resolve, reject) => {
  httpsGet(url, { headers, timeout: 300_000 }, (response) => {
    if (response.statusCode !== 200) return reject(Error(`${url}: ${response.statusCode}`));
    const chunks: Buffer[] = [];
    response.on("data", (chunk: Buffer) => chunks.push(chunk)).on("end", () => resolve(Buffer.concat(chunks))).on("error", reject);
  }).on("error", reject);
});

const index = `${model.tiles}?service=WFS&version=2.0.0&request=GetFeature&typeNames=BAG3D:tiles&outputFormat=application/json` +
  `&srsName=EPSG:4326&count=1000&bbox=${box.join(",")},urn:ogc:def:crs:EPSG::4326`;
const tiles = ((await (await get(index)).json()) as { features: TileFeature[] }).features.map((f) => f.properties);
await mkdir(out, { recursive: true });
for (const [i, tile] of tiles.entries()) {
  const target = new URL(tile.tile_id.replaceAll("/", "-") + ".city.json.gz", out);
  const sha = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex");
  if (existsSync(target) && sha(await readFile(target)) === tile.cj_sha256) continue;
  const bytes = await raw(tile.cj_download);
  if (sha(bytes) !== tile.cj_sha256) throw Error(`${tile.cj_download}: checksum differs from the tile index.`);
  await writeFile(target, bytes);
  process.stdout.write(`\rtile ${i + 1}/${tiles.length}`);
}
await writeFile(new URL("tiles.json", out), JSON.stringify(tiles.map((t) => t.tile_id).sort()));

// The mapped buildings that name their 3D BAG id, with their outlines.
const [s, w, n, e] = box;
const query = `[out:json][timeout:180];way["building"]["${model.idTag}"](${s},${w},${n},${e});out tags geom;`;
let refs: string | undefined;
for (let attempt = 0; attempt < 6 && !refs; attempt++) {
  if (attempt) await new Promise((resolve) => { setTimeout(resolve, 15_000 * attempt); });
  const mirror = "https://overpass-api.de/api/interpreter";
  const response = await fetch(mirror, { method: "POST", headers, body: new URLSearchParams({ data: query }), signal: AbortSignal.timeout(240_000) })
    .catch(() => null);
  const text = response?.ok ? await response.text() : "";
  if (text.trimStart().startsWith("{")) refs = text;
}
if (!refs) throw Error("Overpass did not answer for the buildings' 3D BAG ids.");
await writeFile(new URL("osm-refs.json", out), refs);
console.log(`\n${tiles.length} tiles, ${(JSON.parse(refs) as { elements: unknown[] }).elements.length} mapped buildings with ${model.idTag}`);
