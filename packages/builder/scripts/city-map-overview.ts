// Writes a paged city's overview (city-overview-format.ts) from its baked pages (city-map-bake-pages.ts) and its city
// blocks (city.json `map.imports` of kind "blocks", downloaded by city-map-import.ts): each block one mass at the
// median height of the buildings standing in it, the buildings of TOWER and up on their own, and the pages' water,
// parks, avenues and rails, thinned to what reads from afar.
//   node --max-old-space-size=16000 --conditions=noopolis-source packages/builder/scripts/city-map-overview.ts <id>
import { readdir, readFile, writeFile } from "node:fs/promises";
import { cityProjection, parseCityAreas, parseCityDefinition } from "@noopolis/model";
import { CITY_UNIT, decodeRuns, eachRingGroup, encodeRun, RAIL_KINDS, WAY_KINDS, WAY_TUNNEL, type CityMapFile } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { CITY_OVERVIEW_VERSION, type CityOverviewFile } from "../src/worlds/engines/street/layout/city-overview-format.ts";
import { pageGrid } from "../src/worlds/engines/street/layout/city-pages.ts";
import { centroid, pointInPolygon, signedArea, type P } from "./city-map-geometry.ts";
import { simplifyLine } from "./city-map-overview-shapes.ts";

const id = process.argv[2] ?? "";
const folder = new URL(`../../registry/cities/${id}/`, import.meta.url);
const city = parseCityDefinition(JSON.parse(await readFile(new URL("city.json", folder), "utf8")), id);
if (!city.map.pages) throw Error(`cities/${id} is not paged.`);
const areas = parseCityAreas(JSON.parse(await readFile(new URL("areas.geo.json", folder), "utf8")));
const proj = cityProjection(city.map.origin);
const extent = areas.features.find((f) => f.properties.role === "extent");
if (extent?.geometry.type !== "Polygon") throw Error(`cities/${id} has no extent polygon.`);
const outline = (extent.geometry.coordinates[0] ?? []).slice(0, -1).map(([lon, lat]) => proj.project(lat, lon));
const grid = pageGrid(outline, city.map.pages.size);

// Buildings from this height up stand on their own over their block (a tower of some twelve storeys).
const TOWER = 36 / CITY_UNIT;
// A block whose buildings cover less of it than this is open ground (a park, a rail yard) and keeps no mass.
const BUILT = 0.25;
const dm = (units: number): number => Math.round(units * CITY_UNIT * 10);

interface Built { centre: P; area: number; top: number; ring: P[] }
const built: Built[] = [], keys: string[] = [], bytes: number[] = [];
const water: P[][] = [], green: P[][] = [], roads: { width: number; points: P[] }[] = [], rails: { kind: number; points: P[] }[] = [];
const greenKinds = new Set([2, 3, 4, 7]);
for (const name of (await readdir(new URL("pages/", folder))).filter((n) => n.endsWith(".json")).sort()) {
  const text = await readFile(new URL(`pages/${name}`, folder), "utf8");
  const { map } = JSON.parse(text) as { map: CityMapFile };
  keys.push(name.replace(/\.json$/, ""));
  bytes.push(text.length);
  let index = 0;
  const outlines = new Set(map.buildings.outline);
  for (const rings of eachRingGroup(map.buildings.rings)) {
    const i = index++, ring = rings[0];
    if (!ring || ring.length < 3 || outlines.has(i)) continue;
    built.push({ centre: centroid(ring), area: Math.abs(signedArea(ring)), top: (map.buildings.height[i] ?? 0) / 10 / CITY_UNIT, ring });
  }
  for (const rings of eachRingGroup(map.water.rings)) if (rings[0] && Math.abs(signedArea(rings[0])) > 40) water.push(simplifyLine(rings[0], 1, true));
  let c = 0;
  for (const rings of eachRingGroup(map.cover.rings)) {
    const kind = map.cover.kind[c++] ?? 0;
    if (greenKinds.has(kind) && rings[0] && Math.abs(signedArea(rings[0])) > 150) green.push(simplifyLine(rings[0], 1, true));
  }
  decodeRuns(map.ways.points).forEach((points, w) => {
    const kind = WAY_KINDS[map.ways.kind[w] ?? 0];
    if ((kind !== "main" && kind !== "busway") || (map.ways.flags[w] ?? 0) & WAY_TUNNEL) return;
    const lanes = map.ways.lanes[w] ?? 0, width = (map.ways.width[w] ?? 0) / 10 || (lanes ? lanes * 3.2 : 9);
    roads.push({ width: width / CITY_UNIT, points: simplifyLine(points, 0.8, false) });
  });
  decodeRuns(map.rails.points).forEach((points, w) => {
    if ((map.rails.flags[w] ?? 0) & WAY_TUNNEL) return;
    rails.push({ kind: map.rails.kind[w] ?? 0, points: simplifyLine(points, 0.8, false) });
  });
}

// The blocks: each building falls in the block holding its centre, by a coarse grid of the blocks' boxes.
const blockSpec = city.map.imports?.find((each) => each.kind === "blocks");
if (!blockSpec) throw Error(`cities/${id} names no blocks import.`);
const blocksFile = new URL(`../../../.local/osm/${id}/open-data/${blockSpec.file}`, import.meta.url);
const geo = JSON.parse(await readFile(blocksFile, "utf8")) as { features: { geometry: { type: string; coordinates: number[][][][] | number[][][] } }[] };
const blocks: { ring: P[]; area: number; members: Built[] }[] = [];
for (const feature of geo.features) {
  const polys = feature.geometry.type === "MultiPolygon" ? feature.geometry.coordinates as number[][][][] : [feature.geometry.coordinates as number[][][]];
  for (const poly of polys) {
    const ring = (poly[0] ?? []).map(([lon = 0, lat = 0]) => proj.project(lat, lon));
    if (ring.length > 3) blocks.push({ ring: simplifyLine(ring, 0.4, true), area: Math.abs(signedArea(ring)), members: [] });
  }
}
const CELL = 64, cells = new Map<string, number[]>();
blocks.forEach((block, i) => {
  const xs = block.ring.map((p) => p[0]), zs = block.ring.map((p) => p[1]);
  for (let x = Math.floor(Math.min(...xs) / CELL); x <= Math.floor(Math.max(...xs) / CELL); x++)
    for (let z = Math.floor(Math.min(...zs) / CELL); z <= Math.floor(Math.max(...zs) / CELL); z++) {
      const key = x + "," + z, list = cells.get(key);
      if (list) list.push(i); else cells.set(key, [i]);
    }
});
const towers: Built[] = [];
for (const b of built) {
  if (b.top >= TOWER) { towers.push(b); continue; }
  const at = (cells.get(Math.floor(b.centre[0] / CELL) + "," + Math.floor(b.centre[1] / CELL)) ?? []).find((i) => pointInPolygon(b.centre, blocks[i]!.ring));
  if (at !== undefined) blocks[at]!.members.push(b);
}

const file: CityOverviewFile = {
  version: CITY_OVERVIEW_VERSION, unit: CITY_UNIT, origin: city.map.origin,
  attribution: "Map data © OpenStreetMap contributors (ODbL); " + (city.map.imports ?? []).map((each) => each.attribution).join("; "),
  outline: [], bounds: [grid.left, grid.left + grid.columns * grid.size, grid.near, grid.near + grid.rows * grid.size],
  pages: { ...grid, keys, bytes },
  blocks: { rings: [], height: [] }, towers: { rings: [], height: [] }, water: { rings: [] }, green: { rings: [] },
  roads: { width: [], points: [] }, rails: { kind: [], points: [] },
};
encodeRun(signedArea(outline) > 0 ? outline : [...outline].reverse(), file.outline);
let massCount = 0;
for (const block of blocks) {
  const area = block.members.reduce((sum, b) => sum + b.area, 0);
  if (area < BUILT * block.area) continue;
  // The height half the block's built ground reaches.
  const sorted = [...block.members].sort((a, b) => a.top - b.top);
  let seen = 0, top = 0;
  for (const b of sorted) { seen += b.area; top = b.top; if (seen >= area / 2) break; }
  encodeRun(block.ring, file.blocks.rings);
  file.blocks.height.push(dm(top));
  massCount++;
}
for (const tower of towers) {
  encodeRun(simplifyLine(tower.ring, 0.3, true), file.towers.rings);
  file.towers.height.push(dm(tower.top));
}
for (const ring of water) encodeRun(ring, file.water.rings);
for (const ring of green) encodeRun(ring, file.green.rings);
for (const road of roads) { file.roads.width.push(Math.round(road.width * CITY_UNIT * 10)); encodeRun(road.points, file.roads.points); }
for (const rail of rails) { file.rails.kind.push(rail.kind); encodeRun(rail.points, file.rails.points); }

const json = JSON.stringify(file);
if (json.length > city.map.pages.overviewBytes) console.warn(`overview: ${json.length} bytes over ${city.map.pages.overviewBytes}`);
await writeFile(new URL("overview.json", folder), json + "\n");
console.log(`overview: ${keys.length} pages (${(bytes.reduce((a, b) => a + b, 0) / 1e6).toFixed(1)} MB), blocks ${massCount} of ${blocks.length}, ` +
  `towers ${towers.length}, water ${water.length}, green ${green.length}, roads ${roads.length}, rails ${rails.length} (${RAIL_KINDS.join("/")}), ${(json.length / 1e6).toFixed(2)} MB`);
