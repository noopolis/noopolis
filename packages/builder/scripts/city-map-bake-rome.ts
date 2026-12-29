// Deterministically bakes Imperial Rome (AD 320) into packages/registry/cities/rome/map.json and settled.json
// using the exact CityMapFile format shared by all real-city worlds. Run:
//   node --conditions=noopolis-source packages/builder/scripts/city-map-bake-rome.ts
import { countryside } from "./city-map-bake-countryside.ts";
import { readFile, writeFile } from "node:fs/promises";
import { cityProjection, parseCityAreas, parseCityDefinition } from "@noopolis/model";
import {
  BARRIER_KINDS, BUILDING_STATUSES, BUILDING_USES, CITY_MAP_VERSION, CITY_UNIT, COVER_KINDS, FURNITURE_KINDS, MAP_QUANTUM,
  ROOF_SHAPES, WAY_KINDS, encodeRun, type CityMapFile,
} from "../src/worlds/engines/street/layout/city-map-format.ts";
import { pointInPolygon, signedArea, type P } from "./city-map-geometry.ts";
import { settle } from "./city-map-settle.ts";
import { buildFurniture, buildTrees, buildUrbanFabric } from "./city-map-bake-rome-fabric.ts";
import { clearCrowns, clearGates, clearWays, joinLanes, onStreet, supersedeInStreets } from "./city-map-bake-rome-clearways.ts";
import { doorAlleys, doorGround } from "./city-map-bake-rome-alleys.ts";
import { buildInfill, yieldPlots } from "./city-map-bake-rome-infill.ts";
import { INFILL_AREAS, INFILL_LANES, INFILL_OTHER_AREAS, SERVIAN_WALL_OPPIAN_GAP, SERVIAN_WALL_OPPIAN_LINE } from "./city-map-bake-rome-infill-data.ts";
import { footprintOverlap } from "../src/worlds/shared/layout/footprint-overlap.ts";
import { buildCampusMartiusMonuments } from "./city-map-bake-rome-campus-monuments.ts";
import { buildTranstiberimMonuments } from "./city-map-bake-rome-transtiberim-monuments.ts";
import { buildAventineMonuments } from "./city-map-bake-rome-aventine-monuments.ts";
import { buildCaelianMonuments, strip, CAELIAN_SUPERSEDED_MONUMENTS } from "./city-map-bake-rome-caelian-monuments.ts";
import { buildEsquilineMonuments, ESQUILINE_SUPERSEDED_MONUMENTS } from "./city-map-bake-rome-esquiline-monuments.ts";
import { esquilineBTerraces } from "./city-map-bake-rome-esquiline-b-streets.ts";
import { buildQuirinalCovers, buildQuirinalWays, quirinalTerraces, quirinalWithin } from "./city-map-bake-rome-quirinal-streets.ts";
import { buildQuirinalMonuments } from "./city-map-bake-rome-quirinal-monuments.ts";
import { buildEsquilineBMonuments } from "./city-map-bake-rome-esquiline-b-monuments.ts";
import {
  HOUSEHOLD_PARCELS_CAELIAN, HOUSEHOLD_PARCELS_ESQUILINE, ZONES_AVENTINE, ZONES_CAELIAN, ZONES_ESQUILINE, HOUSEHOLD_PARCELS_ESQUILINE_B, ZONES_ESQUILINE_B,
  HOUSEHOLD_PARCELS_QUIRINAL, ZONES_QUIRINAL,
} from "./city-map-bake-rome-fabric-data.ts";
import { buildMonuments, type RawBuilding } from "./city-map-bake-rome-monuments.ts";
import { buildCovers, buildWays, type RawWay } from "./city-map-bake-rome-streets.ts";
import { buildTiber } from "./city-map-bake-rome-tiber.ts";
import { buildRomeTerrain, ROME_BASE_COLS, ROME_CAELIAN_COLS, ROME_GRID_COLS, romeTerrainFar, romeTerrainRight } from "./city-map-bake-rome-terrain.ts";

const ATTRIBUTION_AVENTINE =
  "Imperial Rome AD 320 (derived map CC BY-SA 4.0): Pleiades (CC BY 3.0), OpenStreetMap contributors (ODbL 1.0, coordinates only), Lanciani Forma Urbis Romae 1893-1901 (Public Domain), Regione Lazio CTRN DTM 2002-2003 (CC BY 4.0), SITAR Open Geoservices by Soprintendenza Speciale Archeologia Belle Arti e Paesaggio di Roma (https://www.archeositarproject.it/open-data/, CC BY-SA 4.0 https://creativecommons.org/licenses/by-sa/4.0/; changes: AD 320 Campus Martius, Via Lata, Transtiberim, Aventine, Emporium and Piscina Publica floor medians calibrated and Severan Marble Plan footprints cross-checked)";
const ATTRIBUTION_CAELIAN =
  "Imperial Rome AD 320 (derived map CC BY-SA 4.0): Pleiades (CC BY 3.0), OpenStreetMap contributors (ODbL 1.0, coordinates only), Lanciani Forma Urbis Romae 1893-1901 (Public Domain), Regione Lazio CTRN DTM 2002-2003 (CC BY 4.0), SITAR Open Geoservices by Soprintendenza Speciale Archeologia Belle Arti e Paesaggio di Roma (https://www.archeositarproject.it/open-data/, CC BY-SA 4.0 https://creativecommons.org/licenses/by-sa/4.0/; changes: AD 320 Campus Martius, Via Lata, Transtiberim, Aventine, Emporium and Piscina Publica floor medians calibrated and Severan Marble Plan footprints cross-checked; Caelian, Lateran and Porta Capena: Regione Lazio CTRN DTM elements 374113, 374114, 374073 and 374074 added, Aurelian Wall line from OpenStreetMap coordinates only, sites registered on Lanciani Tavole 36, 37 and 42)";
const ATTRIBUTION_ESQUILINE_A =
  ATTRIBUTION_CAELIAN.slice(0, -1) +
  "; Esquiline Part A (Colosseum valley, Velia, Oppian and Subura): sites and streets registered on Lanciani Tavole 23, 29 and 30 " +
  "(https://exhibits.stanford.edu/lanciani), Pleiades (https://pleiades.stoa.org/), OpenStreetMap (https://www.openstreetmap.org/copyright))";
const ATTRIBUTION_ESQUILINE_B =
  ATTRIBUTION_ESQUILINE_A.slice(0, -1) +
  "; Esquiline Part B (Esquiline plateau and Sessorium): sites, walls and streets registered on Lanciani Tavole 23, 24, 30, 31 and 32 and OpenStreetMap outlines (coordinates only))";
const ATTRIBUTION_FULL =
  ATTRIBUTION_ESQUILINE_B.slice(0, -1) +
  "; Quirinal, Viminal, Pincian and eastern Via Lata: sites, walls and streets registered on Lanciani Tavole 2, 3, 9, 10, 11, 15, 16, 17 and 22 and OpenStreetMap outlines (coordinates only))";

const folder = new URL("../../registry/cities/rome/", import.meta.url);
const city = parseCityDefinition(JSON.parse(await readFile(new URL("city.json", folder), "utf8")), "rome");
const areas = parseCityAreas(JSON.parse(await readFile(new URL("areas.geo.json", folder), "utf8")));
const proj = cityProjection(city.map.origin);

const extent = areas.features.find((f) => f.properties.role === "extent");
if (extent?.geometry.type !== "Polygon") throw Error("cities/rome/areas.geo.json needs an extent Polygon.");
// ROME_HIDE_AVENTINE and ROME_HIDE_CAELIAN are the debug switches for the control proofs: see the notes above the
// district geometry below. Hiding the Aventine hides the Caelian too (both were laid after the base city).
const hideMode = process.env["ROME_HIDE_AVENTINE"] ?? "";
const caelianMode = process.env["ROME_HIDE_CAELIAN"] ?? "";
const esquilineMode = process.env["ROME_HIDE_ESQUILINE"] ?? "";
const esquilineBMode = process.env["ROME_HIDE_ESQUILINE_B"] ?? "";
const quirinalMode = process.env["ROME_HIDE_QUIRINAL"] ?? "";
const hideAventine = hideMode === "1" || hideMode === "geometry";
const hideCaelian = hideAventine || caelianMode === "1" || caelianMode === "geometry";
const hideEsquiline = hideCaelian || esquilineMode === "1" || esquilineMode === "geometry";
const hideEsquilineB = hideEsquiline || esquilineBMode === "1";
const hideQuirinal = hideEsquilineB || quirinalMode === "1";
/** The city outline before the Caelian lobe was added east of it: the Aventine-era rectangle. */
const AVENTINE_EXTENT: [lon: number, lat: number][] = [[12.4605, 41.8718], [12.4988, 41.8718], [12.4988, 41.9122], [12.4605, 41.9122]];
/** The city outline before Esquiline Part B grew it over the plateau and the Sessorium. */
const ESQUILINE_A_EXTENT: [lon: number, lat: number][] = [
  [12.4605, 41.8718], [12.5135, 41.8718], [12.5135, 41.8898], [12.4988, 41.8898], [12.4988, 41.9122], [12.4605, 41.9122],
];
/** The city outline before the Quirinal grew it to Porta Nomentana and the Praetorian camp. */
const ESQUILINE_B_EXTENT: [lon: number, lat: number][] = [
  [12.4605, 41.8718], [12.5135, 41.8718], [12.5135, 41.8862], [12.5193, 41.8862], [12.5193, 41.8985], [12.4988, 41.8985], [12.4988, 41.9122], [12.4605, 41.9122],
];
const outlineLonLat = caelianMode === "1" || hideMode === "1" ? AVENTINE_EXTENT : hideEsquilineB ? ESQUILINE_A_EXTENT : hideQuirinal ? ESQUILINE_B_EXTENT
  : (extent.geometry.coordinates[0] ?? []).slice(0, -1).map(([lon, lat]): [number, number] => [lon, lat]);
const ringOf = (lonLat: readonly [number, number][]): P[] => lonLat.map(([lon, lat]) => proj.project(lat, lon));
const woundRing = (ring: P[]): P[] => (signedArea(ring) > 0 ? ring : [...ring].reverse());
/** The south edge of the city outline before the Aventine extent was added (scene units). */
const BASE_OUTLINE_FAR = 647.9;
const wound: P[] = woundRing(ringOf(outlineLonLat));
const outline: P[] = hideMode === "1" ? wound.map((p): P => [p[0], Math.min(p[1], BASE_OUTLINE_FAR)]) : wound;
/** The outline every earlier district is laid in, so none of its lots or trees changes when the outline grows. */
const earlierOutline: P[] = hideEsquilineB ? outline : woundRing(ringOf(ESQUILINE_A_EXTENT));
const esquilineBOutline: P[] = hideQuirinal ? outline : woundRing(ringOf(ESQUILINE_B_EXTENT));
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
// The city before the Caelian lobe reached east of it: the right edge of its box (map.inner).
const INNER_RIGHT = Math.round(proj.project(41.9, 12.4988)[0]);
const gridCols = hideCaelian ? ROME_BASE_COLS : hideEsquilineB ? ROME_CAELIAN_COLS : ROME_GRID_COLS;
if (!hideCaelian) bounds[1] = Math.max(bounds[1], romeTerrainRight(bounds[0], gridCols));
// The city before the Aventine district reached south to this z: its sky and weather keep to that box (map.core).
const CORE_FAR = 648;
const ROME_BASE_GRID_ROWS = 148;
const terrain = await buildRomeTerrain(proj, bounds, water, island, hideMode === "1", gridCols, [...(hideEsquilineB ? [] : esquilineBTerraces(proj)), ...(hideQuirinal ? [] : quirinalTerraces(proj))]);
const monuments = [...buildMonuments(proj), ...buildCampusMartiusMonuments(proj), ...buildTranstiberimMonuments(proj)];
// Everything the Aventine district adds is laid after the base city and appended after the base fabric, so every
// earlier building, cover, tree and street keeps its index and its position (tint, window and tree streams key on them).
// ROME_HIDE_AVENTINE=1 is the debug switch that leaves out the district's buildings, covers, streets, trees and lamps
// and cuts the bounds and the terrain back to the base city's box, so the earlier districts draw as if the Aventine
// geometry were hidden (=geometry keeps the grown bounds and terrain). See rome/aventine/README.md for the control.
// The Caelian, Lateran and Porta Capena district (Regiones I and II) is laid after the Aventine the same way: its
// buildings, covers, streets and fabric are appended after everything the Aventine appended, no earlier index moves.
// ROME_HIDE_CAELIAN=1 leaves out its buildings, covers, streets, trees and lamps and cuts the bounds, outline and
// terrain back to the Aventine-era box (=geometry keeps the grown bounds and terrain), so every earlier district draws
// exactly as at 63c27ebcd. See rome/caelian/README.md for the control.
// ROME_HIDE_ESQUILINE_B=1 does the same for the plateau and the Sessorium, laid last. Houses, covers and terrain are then the
// ones that shipped with Part A; streets, torches and trees also carry the repairs of city-map-bake-rome-clearways.ts.
// ROME_HIDE_QUIRINAL=1 leaves out the Quirinal, laid after everything of the Esquiline, its walls, lanes and infill included.
const aventineMonuments = hideAventine ? [] : buildAventineMonuments(proj);
const caelianMonuments = hideCaelian ? [] : buildCaelianMonuments(proj);
const esquilineMonuments = hideEsquiline ? [] : buildEsquilineMonuments(proj);
const esquilineBMonuments = hideEsquilineB ? [] : buildEsquilineBMonuments(proj);
const quirinalMonuments = hideQuirinal ? [] : buildQuirinalMonuments(proj);
const hides = (c: { aventine?: true; caelian?: true; esquiline?: true; esquilineB?: true }): boolean =>
  (hideAventine && !!c.aventine) || (hideCaelian && !!c.caelian) || (hideEsquiline && !!c.esquiline) || (hideEsquilineB && !!c.esquilineB);
const allCovers = buildCovers(proj).filter((c) => !hides(c)).map((c) => (hideAventine && c.ghost ? { ...c, ghost: false } : c));
const allWays = buildWays(proj, tiber).filter((w) => !hides(w));
const covers = allCovers.filter((c) => !c.aventine && !c.caelian && !c.esquiline && !c.esquilineB);
const ways = allWays.filter((w) => !w.aventine && !w.caelian && !w.esquiline && !w.esquilineB);
const aventine = { monuments: aventineMonuments, covers: allCovers.filter((c) => c.aventine), ways: allWays.filter((w) => w.aventine), zones: ZONES_AVENTINE };
const caelian = {
  monuments: caelianMonuments, covers: allCovers.filter((c) => c.caelian), ways: allWays.filter((w) => w.caelian), zones: ZONES_CAELIAN, households: HOUSEHOLD_PARCELS_CAELIAN,
  replaces: CAELIAN_SUPERSEDED_MONUMENTS,
};
const esquiline = {
  monuments: esquilineMonuments, covers: allCovers.filter((c) => c.esquiline), ways: allWays.filter((w) => w.esquiline), zones: ZONES_ESQUILINE, households: HOUSEHOLD_PARCELS_ESQUILINE,
  replaces: ESQUILINE_SUPERSEDED_MONUMENTS,
};
const esquilineB = {
  monuments: esquilineBMonuments, covers: allCovers.filter((c) => c.esquilineB), ways: allWays.filter((w) => w.esquilineB), zones: ZONES_ESQUILINE_B, households: HOUSEHOLD_PARCELS_ESQUILINE_B, outline: esquilineBOutline, narrowPaths: true,
};
// Its plain houses of the base city stood in one grid over the hills, without a street: the drawn blocks take their ground.
const quirinalLatLon: [number, number][] = [[12.4839, 41.8979], [12.4911, 41.8979], [12.4911, 41.9068], [12.4848, 41.9068], [12.4829, 41.9052], [12.4839, 41.9016]];
const quirinal = {
  monuments: quirinalMonuments, covers: hideQuirinal ? [] : buildQuirinalCovers(proj), ways: hideQuirinal ? [] : buildQuirinalWays(proj),
  zones: ZONES_QUIRINAL, households: HOUSEHOLD_PARCELS_QUIRINAL, outline: quirinalWithin(proj), narrowPaths: true, gridded: true, clears: ringOf(quirinalLatLon),
};
const earlierDistricts = [...(hideAventine ? [] : [aventine]), ...(hideCaelian ? [] : [caelian]), ...(hideEsquiline ? [] : [esquiline]), ...(hideEsquilineB ? [] : [esquilineB])];
const earlierFabric = buildUrbanFabric(proj, earlierOutline, monuments, covers, ways, water, earlierDistricts);
const fabricAll = hideQuirinal ? earlierFabric : buildUrbanFabric(proj, earlierOutline, monuments, covers, ways, water, [...earlierDistricts, quirinal]);
// A base building the district was laid across keeps its slot as a one-point ring: nothing is drawn for it, not even a name.
const hollow = (b: RawBuilding): RawBuilding => {
  if (!b.superseded) return b;
  const hollowed: RawBuilding = { ...b, rings: [[b.rings[0]![0]!]] };
  delete hollowed.name;
  return hollowed;
};
// The base monuments the Caelian and Esquiline replace keep their slots too.
const isSupersededBase = (name: string | undefined): boolean =>
  !!name && ((!hideCaelian && CAELIAN_SUPERSEDED_MONUMENTS.has(name)) || (!hideEsquiline && ESQUILINE_SUPERSEDED_MONUMENTS.has(name)));
const baseMonuments = monuments.map((m): RawBuilding => isSupersededBase(m.name) ? { ...m, superseded: true } : m);
if (hideMode === "1") bounds[3] = CORE_FAR;
const lanes: RawWay[] = hideEsquilineB ? [] : INFILL_LANES.map((l) => ({ ...l, points: [...l.points], esquilineB: true }));
const openCovers = [...allCovers, ...quirinal.covers];
/** Everything laid, with the streets drawn clear of every wall and pier; the lots keep the lines the houses were laid along. */
function layCity(fabric: readonly RawBuilding[], newest: readonly RawBuilding[], openGround: typeof openCovers, newestWays: readonly RawWay[]): { cleared: RawBuilding[]; drawnWays: RawWay[]; earlier: number } {
  const at = (stage: number): RawBuilding[] => fabric.filter((b) => b.stage === stage);
  const laid = [...baseMonuments, ...fabric.filter((b) => b.stage === undefined || b.stage < 1), ...aventineMonuments, ...caelianMonuments, ...at(1), ...esquilineMonuments, ...at(2), ...esquilineBMonuments, ...at(3)];
  const gatedEarlier = clearGates(laid), gated = [...gatedEarlier, ...newest, ...at(4)], known = new Set([...laid, ...newest, ...at(4)]), changed = new Set(gated.filter((b) => !known.has(b)));
  const streets = clearWays(joinLanes(joinLanes(allWays, lanes), newestWays), gated);
  const drawnWays = joinLanes(streets, doorAlleys(supersedeInStreets(gated, streets, changed, footprintOverlap), openGround, streets, water), "far");
  return { cleared: supersedeInStreets(gated, drawnWays, changed, footprintOverlap), drawnWays, earlier: gatedEarlier.length };
}
const before = layCity(earlierFabric, [], allCovers, []), now = hideQuirinal ? before : layCity(fabricAll, quirinalMonuments, openCovers, quirinal.ways);
const { cleared, drawnWays } = now, newest = cleared.slice(now.earlier).filter((b) => !b.superseded);
// The ground the Esquiline leaves open is parcelled out last, after the last reach of the Republican wall.
const servian = hideEsquilineB ? [] : strip(SERVIAN_WALL_OPPIAN_LINE, 3.6, 7, "Servian Wall Esquiline", "reconstructed", { pieceM: 90, trimM: 1.2, gaps: [[SERVIAN_WALL_OPPIAN_GAP, 4]] });
// It is laid as it stood before the Quirinal, so that no house of it moves; what the Quirinal stands on gives way in its slot.
const parcels = buildInfill(hideEsquilineB ? [] : INFILL_AREAS, [...before.cleared.filter((b) => !b.superseded), ...servian], allCovers, before.drawnWays, water);
// The other regions follow it, each on its own.
for (const area of hideEsquilineB ? [] : INFILL_OTHER_AREAS) {
  const more = buildInfill([area], [...before.cleared.filter((b) => !b.superseded), ...servian, ...parcels.buildings], [...allCovers, ...parcels.covers], before.drawnWays, water, {});
  parcels.buildings.push(...more.buildings);
  parcels.covers.push(...more.covers);
  parcels.barriers.push(...more.barriers);
}
// Every street and door path the earlier city did not have.
const earlierWays = new Set(before.drawnWays.map((w) => JSON.stringify(w.points))), laterWays = drawnWays.filter((w) => !earlierWays.has(JSON.stringify(w.points)));
const infill = { ...(hideQuirinal ? parcels : yieldPlots(parcels, newest, laterWays, footprintOverlap)), buildings: hideQuirinal ? parcels.buildings : supersedeInStreets(parcels.buildings, drawnWays, new Set(newest), footprintOverlap) };
// Then the ground the Quirinal leaves open, round everything that stands there and where an earlier plot gave way.
const plots = buildInfill(hideQuirinal ? [] : [quirinalWithin(proj), ...INFILL_AREAS, ...INFILL_OTHER_AREAS], [...cleared.filter((b) => !b.superseded), ...servian, ...infill.buildings.filter((b) => !b.superseded)], [...openCovers, ...infill.covers], drawnWays, water, { quirinal: true }, doorGround(cleared));
const groundCovers = [...allCovers, ...infill.covers, ...quirinal.covers, ...plots.covers];
const buildings = [...cleared.slice(0, now.earlier), ...servian, ...infill.buildings, ...cleared.slice(now.earlier), ...plots.buildings].map((raw) => {
  const b = hollow(raw);
  const baseM = terrain.buildingBaseM(b.rings[0] ?? []);
  return { ...b, baseM, heightM: Math.round((baseM + b.heightM) * 10) / 10 };
});
const standingNow = buildings.filter((b) => !b.superseded);
const trees = clearCrowns(buildTrees(earlierOutline, standingNow, groundCovers, drawnWays, water, esquilineBOutline, outline), standingNow, groundCovers, drawnWays, water, [...infill.barriers, ...plots.barriers]);
// No torch stands in a wall, an aqueduct pier or a carriageway: its foot (0.3 m) stays clear of every building, also after
// the map rounds both to its grid (0.24 m).
const TORCH_FOOT: readonly P[] = [[0, 0], ...Array.from({ length: 8 }, (_, i): P => [Math.cos((i * Math.PI) / 4) * 0.54 / CITY_UNIT, Math.sin((i * Math.PI) / 4) * 0.54 / CITY_UNIT])];
const standing = standingNow.map((b) => b.rings[0]!);
const roadway = drawnWays.filter((w) => w.kind !== "footway");
const free = (at: P): boolean => !onStreet(at, roadway) && TORCH_FOOT.every(([dx, dz]) => !standing.some((ring) => pointInPolygon([at[0] + dx, at[1] + dz], ring)));
const furniture = [
  ...buildFurniture(drawnWays.filter((w) => !w.esquilineB && !w.quirinal), 1.2, free), ...buildFurniture(drawnWays.filter((w) => w.esquilineB), 0.7, free),
  ...buildFurniture(drawnWays.filter((w) => w.quirinal), 0.7, free),
];

const file: CityMapFile = {
  version: CITY_MAP_VERSION,
  attribution: hideCaelian ? ATTRIBUTION_AVENTINE : hideEsquiline ? ATTRIBUTION_CAELIAN : hideEsquilineB ? ATTRIBUTION_ESQUILINE_A : hideQuirinal ? ATTRIBUTION_ESQUILINE_B : ATTRIBUTION_FULL,
  unit: CITY_UNIT,
  origin: city.map.origin,
  outline: [],
  bounds,
  core: [bounds[0], INNER_RIGHT, bounds[2], CORE_FAR],
  ...(!hideCaelian && { inner: [bounds[0], INNER_RIGHT, bounds[2], romeTerrainFar(bounds[2])] }),
  ...(!hideEsquiline && { districts: hideEsquilineB ? ["esquiline"] : hideQuirinal ? ["esquiline", "esquiline-b"] : ["esquiline", "esquiline-b", "quirinal"] }),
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
for (const c of groundCovers) {
  // A ghost, or ground left bare, keeps its cover slot as a one-point ring, so every later cover keeps its index (seeds, tints, tiles).
  const unseen = c.ghost || "bare" in c, rings = unseen ? [[c.rings[0]![0]!]] : c.rings;
  file.cover.kind.push(COVER_KINDS.indexOf(c.kind));
  file.cover.name.push(nameOf(unseen ? undefined : c.name));
  file.cover.rings.push(rings.length);
  for (const ring of rings) encodeRun(ring, file.cover.rings);
}
for (const canal of canals) {
  file.canals.name.push(nameOf(canal.name));
  encodeRun(canal.points, file.canals.points);
}
for (const w of drawnWays) {
  file.ways.kind.push(WAY_KINDS.indexOf(w.kind));
  file.ways.flags.push(w.flags ?? 0);
  file.ways.layer.push(0);
  file.ways.name.push(nameOf(w.name));
  file.ways.width.push(Math.round((w.widthM ?? 0) * 10));
  file.ways.lanes.push(0);
  encodeRun(w.points, file.ways.points);
}
for (const b of [...infill.barriers, ...plots.barriers]) {
  file.barriers.kind.push(BARRIER_KINDS.indexOf(b.kind));
  encodeRun(b.points, file.barriers.points);
}
encodeRun(trees, file.trees);
for (const item of furniture) file.furniture.kind.push(FURNITURE_KINDS.indexOf(item.kind));
encodeRun(furniture.map((item) => item.at), file.furniture.points);

// Sanity check: every quantised coordinate is finite.
if (!Number.isFinite(MAP_QUANTUM)) throw Error("Invalid MAP_QUANTUM.");

const mapPath = new URL("map.json", folder);
const json = JSON.stringify(file);
await writeFile(mapPath, json + "\n");
console.log(`baked rome: ${buildings.length} buildings (${monuments.length + aventineMonuments.length + caelianMonuments.length + esquilineMonuments.length + esquilineBMonuments.length + quirinalMonuments.length} monuments, ${fabricAll.length} urban blocks), ` +
  `${drawnWays.length} ways, ${groundCovers.length} covers, ${trees.length} trees, ${furniture.length} furniture (${(json.length / 1024).toFixed(1)} KB)`);
await settle("rome");
