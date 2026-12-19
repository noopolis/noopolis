// Deterministically bakes Imperial Rome (AD 320) into packages/registry/cities/rome/map.json and settled.json
// using the exact CityMapFile format shared by all real-city worlds. Run:
//   node --conditions=noopolis-source packages/builder/scripts/city-map-bake-rome.ts
import { countryside } from "./city-map-bake-countryside.ts";
import { readFile, writeFile } from "node:fs/promises";
import { cityProjection, parseCityAreas, parseCityDefinition } from "@noopolis/model";
import {
  BUILDING_STATUSES, BUILDING_USES, CITY_MAP_VERSION, CITY_UNIT, COVER_KINDS, FURNITURE_KINDS, MAP_QUANTUM,
  ROOF_SHAPES, WAY_KINDS, encodeRun, type CityMapFile,
} from "../src/worlds/engines/street/layout/city-map-format.ts";
import { signedArea, type P } from "./city-map-geometry.ts";
import { settle } from "./city-map-settle.ts";
import { buildFurniture, buildTrees, buildUrbanFabric } from "./city-map-bake-rome-fabric.ts";
import { buildCampusMartiusMonuments } from "./city-map-bake-rome-campus-monuments.ts";
import { buildTranstiberimMonuments } from "./city-map-bake-rome-transtiberim-monuments.ts";
import { buildAventineMonuments } from "./city-map-bake-rome-aventine-monuments.ts";
import { buildMonuments, type RawBuilding } from "./city-map-bake-rome-monuments.ts";
import { buildCovers, buildWays } from "./city-map-bake-rome-streets.ts";
import { buildTiber } from "./city-map-bake-rome-tiber.ts";
import { buildRomeTerrain, romeTerrainFar } from "./city-map-bake-rome-terrain.ts";

const ATTRIBUTION =
  "Imperial Rome AD 320 (derived map CC BY-SA 4.0): Pleiades (CC BY 3.0), OpenStreetMap contributors (ODbL 1.0, coordinates only), Lanciani Forma Urbis Romae 1893-1901 (Public Domain), Regione Lazio CTRN DTM 2002-2003 (CC BY 4.0), SITAR Open Geoservices by Soprintendenza Speciale Archeologia Belle Arti e Paesaggio di Roma (https://www.archeositarproject.it/open-data/, CC BY-SA 4.0 https://creativecommons.org/licenses/by-sa/4.0/; changes: AD 320 Campus Martius, Via Lata, Transtiberim, Aventine, Emporium and Piscina Publica floor medians calibrated and Severan Marble Plan footprints cross-checked)";

const folder = new URL("../../registry/cities/rome/", import.meta.url);
const city = parseCityDefinition(JSON.parse(await readFile(new URL("city.json", folder), "utf8")), "rome");
const areas = parseCityAreas(JSON.parse(await readFile(new URL("areas.geo.json", folder), "utf8")));
const proj = cityProjection(city.map.origin);

const extent = areas.features.find((f) => f.properties.role === "extent");
if (extent?.geometry.type !== "Polygon") throw Error("cities/rome/areas.geo.json needs an extent Polygon.");
const rawOutline: P[] = (extent.geometry.coordinates[0] ?? []).slice(0, -1).map(([lon, lat]) => proj.project(lat, lon));
// ROME_HIDE_AVENTINE is the debug switch for the control proof: see the note above the district geometry below.
const hideMode = process.env["ROME_HIDE_AVENTINE"] ?? "";
const hideAventine = hideMode === "1" || hideMode === "geometry";
/** The south edge of the city outline before the Aventine extent was added (scene units). */
const BASE_OUTLINE_FAR = 647.9;
const wound: P[] = signedArea(rawOutline) > 0 ? rawOutline : [...rawOutline].reverse();
const outline: P[] = hideMode === "1" ? wound.map((p): P => [p[0], Math.min(p[1], BASE_OUTLINE_FAR)]) : wound;
const xs = outline.map((p) => p[0]), zs = outline.map((p) => p[1]);

const names: string[] = [], nameIndex = new Map<string, number>();
const nameOf = (name: string | undefined): number => {
  if (!name) return -1;
  let idx = nameIndex.get(name);
  if (idx === undefined) nameIndex.set(name, (idx = names.push(name) - 1));
  return idx;
};

const tiber = buildTiber(proj, hideMode === "1");
const { water, canals, island } = tiber;
const nearZ = Math.round(Math.min(...zs));
const bounds: [number, number, number, number] = [
  Math.round(Math.min(...xs)), Math.round(Math.max(...xs)), nearZ, Math.max(Math.round(Math.max(...zs)), romeTerrainFar(nearZ)),
];
// The city before the Aventine district reached south to this z: its sky and weather keep to that box (map.core).
const CORE_FAR = 648;
const ROME_BASE_GRID_ROWS = 148;
const terrain = await buildRomeTerrain(proj, bounds, water, island, hideMode === "1");
const monuments = [...buildMonuments(proj), ...buildCampusMartiusMonuments(proj), ...buildTranstiberimMonuments(proj)];
// Everything the Aventine district adds is laid after the base city and appended after the base fabric, so every
// earlier building, cover, tree and street keeps its index and its position (tint, window and tree streams key on them).
// ROME_HIDE_AVENTINE=1 is the debug switch that leaves out the district's buildings, covers, streets, trees and lamps
// and cuts the bounds and the terrain back to the base city's box, so the earlier districts draw as if the Aventine
// geometry were hidden (=geometry keeps the grown bounds and terrain). See rome/aventine/README.md for the control.
const aventineMonuments = hideAventine ? [] : buildAventineMonuments(proj);
const allCovers = buildCovers(proj).filter((c) => !hideAventine || !c.aventine).map((c) => (hideAventine && c.ghost ? { ...c, ghost: false } : c));
const allWays = buildWays(proj, tiber).filter((w) => !hideAventine || !w.aventine);
const covers = allCovers.filter((c) => !c.aventine);
const ways = allWays.filter((w) => !w.aventine);
const aventineCovers = allCovers.filter((c) => c.aventine);
const aventineWays = allWays.filter((w) => w.aventine);
const fabric = buildUrbanFabric(proj, outline, monuments, covers, ways, water, hideAventine ? undefined : {
  monuments: aventineMonuments, covers: aventineCovers, ways: aventineWays,
});
// A base building the district was laid across keeps its slot as a one-point ring: nothing is drawn for it.
const hollow = (b: RawBuilding): RawBuilding => b.superseded ? { ...b, rings: [[b.rings[0]![0]!]] } : b;
if (hideMode === "1") bounds[3] = CORE_FAR;
const buildings = [...monuments, ...fabric, ...aventineMonuments].map((raw) => {
  const b = hollow(raw);
  const baseM = terrain.buildingBaseM(b.rings[0] ?? []);
  return { ...b, baseM, heightM: Math.round((baseM + b.heightM) * 10) / 10 };
});
const trees = buildTrees(outline, buildings.filter((b) => !b.superseded), allCovers, allWays, water);
const furniture = buildFurniture(allWays);

const file: CityMapFile = {
  version: CITY_MAP_VERSION,
  attribution: ATTRIBUTION,
  unit: CITY_UNIT,
  origin: city.map.origin,
  outline: [],
  bounds,
  core: [bounds[0], bounds[1], bounds[2], CORE_FAR],
  names,
  buildings: { rings: [], use: [], roof: [], height: [], base: [], year: [], named: [], outline: [], partOf: [], status: [] },
  water: { rings: [] },
  cover: { kind: [], name: [], rings: [] },
  canals: { name: [], points: [] },
  ways: { kind: [], flags: [], layer: [], name: [], width: [], lanes: [], points: [] },
  rails: { kind: [], flags: [], points: [] },
  trees: [],
  stops: { kind: [], name: [], points: [] },
  furniture: { kind: [], points: [] },
  barriers: { kind: [], points: [] },
  horizon: await countryside("rome"),
  terrain: hideMode === "1"
    ? { cols: terrain.cols, rows: ROME_BASE_GRID_ROWS, heights: terrain.heights.slice(0, terrain.cols * ROME_BASE_GRID_ROWS) }
    : { cols: terrain.cols, rows: terrain.rows, heights: terrain.heights },
};

encodeRun(outline, file.outline);
buildings.forEach((b, index) => {
  file.buildings.rings.push(b.rings.length);
  for (const ring of b.rings) encodeRun(ring, file.buildings.rings);
  file.buildings.use.push(BUILDING_USES.indexOf(b.use));
  file.buildings.roof.push(ROOF_SHAPES.indexOf(b.roof));
  file.buildings.height.push(Math.round(b.heightM * 10));
  file.buildings.base.push(Math.round((b.baseM ?? 0) * 10));
  file.buildings.year.push(b.year ?? 320);
  file.buildings.status!.push(b.status ? BUILDING_STATUSES.indexOf(b.status) : -1);
  if (b.name) file.buildings.named.push(index, nameOf(b.name));
});

for (const rings of water) {
  file.water.rings.push(rings.length);
  for (const ring of rings) encodeRun(ring, file.water.rings);
}
for (const c of allCovers) {
  // A ghost keeps its cover slot as a one-point ring, so every later cover keeps its index (seeds, tints, tiles).
  const rings = c.ghost ? [[c.rings[0]![0]!]] : c.rings;
  file.cover.kind.push(COVER_KINDS.indexOf(c.kind));
  file.cover.name.push(nameOf(c.ghost ? undefined : c.name));
  file.cover.rings.push(rings.length);
  for (const ring of rings) encodeRun(ring, file.cover.rings);
}
for (const canal of canals) {
  file.canals.name.push(nameOf(canal.name));
  encodeRun(canal.points, file.canals.points);
}
for (const w of allWays) {
  file.ways.kind.push(WAY_KINDS.indexOf(w.kind));
  file.ways.flags.push(w.flags ?? 0);
  file.ways.layer.push(0);
  file.ways.name.push(nameOf(w.name));
  file.ways.width.push(Math.round((w.widthM ?? 0) * 10));
  file.ways.lanes.push(0);
  encodeRun(w.points, file.ways.points);
}
encodeRun(trees, file.trees);
for (const item of furniture) file.furniture.kind.push(FURNITURE_KINDS.indexOf(item.kind));
encodeRun(furniture.map((item) => item.at), file.furniture.points);

// Sanity check: every quantised coordinate is finite.
if (!Number.isFinite(MAP_QUANTUM)) throw Error("Invalid MAP_QUANTUM.");

const mapPath = new URL("map.json", folder);
const json = JSON.stringify(file);
await writeFile(mapPath, json + "\n");
console.log(`baked rome: ${buildings.length} buildings (${monuments.length + aventineMonuments.length} monuments, ${fabric.length} urban blocks), ` +
  `${allWays.length} ways, ${allCovers.length} covers, ${trees.length} trees, ${furniture.length} furniture (${(json.length / 1024).toFixed(1)} KB)`);
await settle("rome");
