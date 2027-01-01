// Bakes a city's open street survey (city-map-bake-survey-fetch.ts) into what its detail tiles draw:
// packages/registry/cities/<id>/street.json and street/<column>_<row>.json (city-map-survey.ts).
// Usage:
//   node --conditions=noopolis-source packages/builder/scripts/city-map-bake-survey.ts berlin [folder]
import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { cityProjection, parseCityDefinition } from "@noopolis/model";
import { decodeCityMap } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { signedArea } from "../src/worlds/engines/street/layout/city-map-clip.ts";
import { CITY_UNIT, type CityMapFile } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { lineIndex, ringCentre } from "../src/worlds/engines/street/layout/city-map-plane.ts";
import type { SettledMap } from "../src/worlds/engines/street/layout/city-map-settled.ts";
import {
  FAR, HUNG, packField, packLine, SURVEY_MATERIALS, SURVEY_USES, type CitySurveyIndexFile, type CitySurveyTileFile, type SurveyMaterial, type SurveyUse,
} from "../src/worlds/engines/street/layout/city-map-survey.ts";
import type { Point2 } from "../src/worlds/shared/layout/index.ts";
import { SURVEY_LAYERS } from "./city-map-bake-survey-fetch.ts";
import { AreaIndex, boxOf, cutArea, cutLine, drawnArea, joinLines, pointInArea, ringsArea, runOf, type Grid, type Rings } from "./city-map-bake-survey-geometry.ts";
import { farTiles } from "./city-map-bake-survey-far.ts";
import { fillGaps } from "./city-map-bake-survey-gaps.ts";
import { cityMapFiles } from "#city-maps";
import { layMark, paintBarred, paintLine, realPaint, ribbon, TRACED } from "./city-map-bake-survey-marks.ts";
import { namePlates } from "./city-map-bake-survey-names.ts";
import { CAR_ROOM, carLanes, moveBeside, partLanes } from "./city-map-bake-survey-lanes.ts";
import { bearsName } from "./city-map-bake-survey-signs.ts";
import markShapes from "./city-map-marks.json" with { type: "json" };
import { fillRacks, parkCars } from "./city-map-bake-survey-parking.ts";
import { shiftGrids, shiftRoads, shiftTracks, shiftWalks, type Sample } from "./city-map-bake-survey-shift.ts";
import { pavedLanes, repaved, type PavedLine, type Square } from "./city-map-bake-survey-surfaces.ts";
import tracedStreets from "./city-map-traced.json" with { type: "json" };
import { packYardTrees, yardGround } from "./city-map-bake-survey-yards.ts";
import { standStops, stopKerb } from "./city-map-bake-survey-stops.ts";
import { DRIVABLE_WAYS, SIDEWALK_WIDTH, wayHalfWidth, waySidewalkKerbs } from "../src/worlds/engines/street/layout/city-map-way-width.ts";
import { RESIDENT_SCALE } from "../src/worlds/engines/street/layout/city-map-levels.ts";
import { drawnPoints, isCarriageway } from "../src/worlds/engines/street/layout/city-way-drawn.ts";
import { resolveRealTransitStops } from "../src/worlds/engines/street/layout/city-stop-real.ts";
import { resolveCityTransit } from "../src/worlds/engines/street/layout/city-transit-hubs.ts";
import { cityMapScene } from "../src/worlds/engines/street/layout/city-map-scene.ts";
import { isTramTrack } from "../src/worlds/engines/street/layout/city-rail-drawn.ts";
import { clearLanes } from "./city-map-bake-survey-trees.ts";
import { packShift, SHIFT_ROOM } from "../src/worlds/engines/street/layout/city-survey-shift.ts";
import { berlinSociety } from "../src/simulation/cities/index.ts";
import { footprintSpots, objectRow, placeObjects, ringRound, Spots, touchesHouse, type ObjectSource, type ObjectSpot, type Placed, type SurveyFeature } from "./city-map-bake-survey-objects.ts";

const TILE_UNITS = 48, TILE = TILE_UNITS * CITY_UNIT;
// The survey's own two-digit material codes.
const MATERIAL: Record<string, SurveyMaterial> = {
  "01": "concrete", "02": "asphalt", "03": "mosaic", "04": "small-sett", "05": "large-sett", "06": "pavers", "07": "slabs", "08": "stone-slabs",
  "09": "granite-slabs", "10": "large-slabs", "11": "asphalt", "12": "asphalt", "13": "gravel", "14": "sand", "15": "green", "16": "mixed", "17": "mixed",
};
const AREAS: Partial<Record<(typeof SURVEY_LAYERS)[number], SurveyUse>> = {
  cm_fahrbahn: "road", ck_parkflaeche: "parking", bz_gleiskoerper_strab: "tram", ch_radweg: "cycle", cl_gehweg: "walk", by_gehwegueberfahrt: "driveway",
  cf_trennstreifen: "island", ce_gruenflaeche: "green", ci_oeffentlicher_platz: "square", cj_fussgaengerzone: "square", cb_haltestellenwartebereich: "walk",
};
const DRIVEN: ReadonlySet<SurveyUse> = new Set(["road", "parking", "tram"]);
const SOURCES = [
  "Straßenbefahrung 2014, Senatsverwaltung für Mobilität, Verkehr, Klimaschutz und Umwelt Berlin (dl-de/zero-2.0)",
  "Öffentliche Beleuchtung, Senatsverwaltung für Mobilität, Verkehr, Klimaschutz und Umwelt Berlin (dl-de/zero-2.0)",
  "TrueOrthophoto 2024, Senatsverwaltung für Stadtentwicklung, Bauen und Wohnen Berlin (dl-de/zero-2.0)",
];

const [id = "berlin", from] = process.argv.slice(2), home = join("packages/registry/cities", id), folder = resolve(from ?? join(".local/survey", id));
const json = async (file: string): Promise<unknown> => JSON.parse(await readFile(file, "utf8"));
const city = parseCityDefinition(await json(join(home, "city.json")), id), plane = cityProjection(city.map.origin);
const map = decodeCityMap(id, { map: await json(join(home, "map.json")) as CityMapFile, settled: await json(join(home, "settled.json")) as SettledMap }, "kept");
const [left, right, near, far] = map.bounds, grid: Grid = { size: TILE, width: (right - left) * CITY_UNIT, depth: (far - near) * CITY_UNIT };
const metres = ([x, z]: Point2): Point2 => [(x - left) * CITY_UNIT, (z - near) * CITY_UNIT];
const ringOf = (points: readonly (readonly number[])[]): Point2[] => points.map(([lon = 0, lat = 0]) => metres(plane.project(lat, lon)));
// Streets rebuilt since the survey, read off the orthophoto by eye: roads and pavements by their outlines, kerbs as lines.
const rebuilt = ((tracedStreets as Record<string, Record<string, unknown[]>>)[id]) ?? {};
const features = async (layer: string): Promise<SurveyFeature[]> => {
  const file = join(folder, layer + ".json");
  const eyed = (rebuilt[layer] ?? []).map((coordinates) => ({ properties: { material: layer === "cl_gehweg" ? "07" : "02", bor: 1 }, geometry: { type: layer === "bd_bordstein" ? "LineString" : "Polygon", coordinates } }) as unknown as SurveyFeature);
  return existsSync(file) ? [...eyed, ...(await json(file) as { features: SurveyFeature[] }).features] : eyed;
};
const polygonsOf = ({ geometry }: SurveyFeature): Rings[] => {
  const all = (geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates) as number[][][][];
  return all.map((polygon) => polygon.map((ring) => ringOf(ring).slice(0, -1))).filter((rings) => (rings[0]?.length ?? 0) > 2);
};

type Tile = { a: number[][][]; c: number[][]; e: number[][]; p: number[][]; m: number[][]; o: number[][]; w: number[][]; t: number[][]; r: number[][] };
const tiles = new Map<string, Tile>(), report: Record<string, number> = {};
const count = (what: string, n = 1): void => { report[what] = (report[what] ?? 0) + n; };
const tileAt = (column: number, row: number): Tile => {
  const key = column + "_" + row;
  let tile = tiles.get(key);
  if (!tile) tiles.set(key, tile = { a: [], c: [], e: [], p: [], m: [], o: [], w: [], t: [], r: [] });
  return tile;
};

// What the open map says streets and squares are paved with, and squares read off the orthophoto by eye.
const streetLines: PavedLine[] = [], serviceStreets: PavedLine[] = [], squares: Square[] = [];
for (const feature of await features("map_surfaces")) {
  const material = String(feature.properties.material) as SurveyMaterial;
  if (feature.geometry.type === "LineString") (feature.properties.service ? serviceStreets : streetLines).push({ line: ringOf(feature.geometry.coordinates as number[][]), material });
  else for (const rings of polygonsOf(feature)) squares.push({ rings, material });
}
for (const { material, outlines } of (rebuilt["squares"] ?? []) as { material: SurveyMaterial; outlines: number[][][] }[])
  for (const outline of outlines) squares.push({ rings: [ringOf(outline)], material });
const repavedAs = repaved(streetLines);

const covered = new AreaIndex<SurveyUse>(), surveyed: { rings: Rings; use: SurveyUse }[] = [];
for (const [layer, use] of Object.entries(AREAS)) for (const feature of await features(layer)) for (const rings of polygonsOf(feature)) {
  const code = feature.properties.material, given = typeof code === "string" ? MATERIAL[code] : undefined;
  const newer = use === "road" && given === "asphalt" ? repavedAs((p) => pointInArea(p, rings), boxOf(rings[0]!)) : undefined;
  if (newer) count("square metres of asphalt that are " + newer + " today", ringsArea(rings));
  const material = newer ?? given ?? (use === "green" ? "green" : use === "tram" ? "asphalt" : "mixed");
  covered.add(rings, use);
  surveyed.push({ rings, use });
  count(use + " areas");
  const head = [SURVEY_MATERIALS.indexOf(material), SURVEY_USES.indexOf(use), Math.min(3141, Math.round(runOf(rings[0]!) * 1000))];
  cutArea(rings, grid, (column, row, cut) => {
    const off = Math.abs(drawnArea(cut) - ringsArea(cut)) / 1e4;
    if (off > .05) count("square metres drawn wrong", off);
    tileAt(column, row).a.push([head, ...cut.map(packLine)]);
  });
}

// Kerbs: the raised side is the one no vehicle uses.
const byRise = new Map<number, Point2[][]>(), kerbs: Point2[][] = [], raised: { rise: number; line: Point2[] }[] = [];
for (const feature of await features("bd_bordstein")) {
  const lines = (feature.geometry.type === "LineString" ? [feature.geometry.coordinates] : feature.geometry.coordinates) as number[][][];
  const rise = Math.min(3, Math.max(1, Number(feature.properties.bor) || 1));
  for (const raw of lines) {
    const line = ringOf(raw);
    let vote = 0;
    for (let i = 0; i + 1 < line.length; i++) {
      const a = line[i]!, b = line[i + 1]!, length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (length < .05) continue;
      const middle: Point2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], nx = -(b[1] - a[1]) / length * .14, nz = (b[0] - a[0]) / length * .14;
      const driven = (sign: number): number => +!!covered.at([middle[0] + nx * sign, middle[1] + nz * sign], (use) => DRIVEN.has(use));
      vote += length * (driven(-1) - driven(1));
    }
    if (line.length < 2) continue;
    count(vote ? "kerb lines" : "kerb lines with no road beside them");
    const turned = vote < 0 ? line.reverse() : line;
    byRise.set(rise, [...byRise.get(rise) ?? [], turned]);
  }
}
for (const [rise, lines] of byRise) for (const line of joinLines(lines)) {
  kerbs.push(line);
  raised.push({ rise, line });
  cutLine(line, grid, (column, row, cut) => tileAt(column, row).e.push([rise, ...packLine(cut)]));
}

const inMetres = (all: readonly Point2[][][]): Rings[] => all.map((rings) => rings.map((ring) => ring.map(metres)));
const built = inMetres(map.buildings.filter(({ hidden, outline }) => !hidden && !outline).map(({ rings }) => rings));
const carriageways = map.ways.filter((way) => DRIVABLE_WAYS.has(way.kind) && isCarriageway(way)).map((way) => ({
  service: way.kind === "service", line: drawnPoints(map.ways, way).map(metres), half: wayHalfWidth(way) * CITY_UNIT, walk: waySidewalkKerbs(way).some(Boolean) ? SIDEWALK_WIDTH * CITY_UNIT : 0 }));
const gaps = fillGaps({ ...grid, houses: built, water: inMetres(map.water), trees: map.trees.map(metres), kerbs,
  driven: surveyed.filter(({ use }) => DRIVEN.has(use)).map(({ rings }) => rings), raised: [...surveyed.filter(({ use }) => !DRIVEN.has(use)), ...squares].map(({ rings }) => rings), lanes: carriageways,
  // A yard entrance can run beside a main road. Only the service lane itself takes the yard's stones.
  paved: [...pavedLanes(carriageways, streetLines), ...pavedLanes(carriageways.filter((lane) => lane.service), serviceStreets)] });

// The simulated walk and tram lines beside the real pavement and rails: how far the detailed look moves what it draws.
const moved = (samples: readonly Sample[], drawn: (sample: Sample) => boolean = () => true): Point2[][] => samples.flatMap((s, i) => s.near.filter((k) => k > i && drawn(s) && drawn(samples[k]!))
  .map((k): Point2[] => [s, samples[k]!].map(({ at, shift }): Point2 => [at[0] + shift[0], at[1] + shift[1]])));
const tracks = shiftTracks(map.rails.filter(isTramTrack).map(({ points }) => points.map(metres)), covered), trackLines = moved(tracks), trams = lineIndex(trackLines, 12);

// Tree pits stand round the tree the map draws there; a street tree the survey does not know yet gets a round one.
const scene = cityMapScene(berlinSociety()), files = cityMapFiles(id);
const walks = (scene.streetPaths?.walk.edges ?? []).map(({ from: a, to: b, surface }) =>
  ({ from: metres([a[0]!, a[2]!]), to: metres([b[0]!, b[2]!]), kind: surface ?? "" }));
const paths = lineIndex(walks.map(({ from: a, to: b }) => [a, b]), 12), houses = new AreaIndex<true>();
for (const rings of built) houses.add(rings, true);
const trees = map.trees.map(metres), rooted = new Set<number>(), GREEN: ReadonlySet<SurveyUse> = new Set(["walk", "square", "island", "green"]);
const replanted = clearLanes(trees, { inRoad: gaps.inRoad, free: (p) => !!covered.at(p, (use) => GREEN.has(use)) && !covered.at(p, (use) => !GREEN.has(use))
  && !touchesHouse(houses, p, 1) && !trams.near(p, 1.8) && !paths.near(p, .8) });
for (const [i, at] of replanted) {
  count(at ? "trees moved out of a lane" : "trees left out of a lane");
  trees[i] = at ?? [-1e4 - i * 50, -1e4];
}
for (const feature of await features("bn_baumscheibe")) for (const [ring] of polygonsOf(feature)) {
  const middle = ringCentre(ring!);
  let best = -1, gap = 1.7;
  trees.forEach((tree, i) => {
    const d = Math.abs(tree[0] - middle[0]) > 2 ? 9 : Math.hypot(tree[0] - middle[0], tree[1] - middle[1]);
    if (d < gap && !rooted.has(i)) [best, gap] = [i, d];
  });
  const tree = trees[best], small = Math.abs(signedArea(ring!)) < 3;
  if (tree) rooted.add(best);
  const moved = tree && small ? ring!.map(([x, z]): Point2 => [x + tree[0] - middle[0], z + tree[1] - middle[1]]) : ring!;
  count(tree ? "tree pits with their tree" : "tree pits without a tree");
  cutArea([moved], grid, (column, row, [cut]) => tileAt(column, row).p.push(packLine(cut!)));
}
trees.forEach((tree, i) => {
  const use = rooted.has(i) ? undefined : covered.at(tree);
  if (use && DRIVEN.has(use)) count("trees on a surveyed road");
  if (!use || use === "green") return;
  count("tree pits added under a newer tree");
  const ring = Array.from({ length: 8 }, (_, k): Point2 => [tree[0] + .55 * Math.cos(k * Math.PI / 4), tree[1] + .55 * Math.sin(k * Math.PI / 4)]);
  cutArea([ring], grid, (column, row, [cut]) => tileAt(column, row).p.push(packLine(cut!)));
});

const pointed = SURVEY_LAYERS.filter((layer) => /^a[a-z]1?_|^bq_|^bj_|^beleuchtung$/.test(layer) && !layer.startsWith("an_"));
const sources: ObjectSource[] = [];
for (const layer of pointed) for (const { geometry, properties } of await features(layer)) {
  let nested = geometry.coordinates as number[] | number[][] | number[][][] | number[][][][];
  while (Array.isArray((nested as number[][])[0]?.[0])) nested = (nested as number[][][])[0]!;
  const ring = ringOf(typeof nested[0] === "number" ? [nested as number[]] : nested as number[][]);
  const at = ring.length > 2 ? ringCentre(ring) : ring.length === 2 ? [(ring[0]![0] + ring[1]![0]) / 2, (ring[0]![1] + ring[1]![1]) / 2] as Point2 : ring[0]!;
  sources.push({ layer, at, ring, properties });
}
// What only the open map knows (city-map-bake-survey-fetch.ts), as far as it stands on a surveyed street.
const extras = await features("map_extras"), cycleStreets = lineIndex(extras.flatMap(({ properties, geometry }) => properties.look === "cycle-street" ? [ringOf(geometry.coordinates as number[][])] : []), 16);
for (const { geometry, properties } of extras) {
  if (properties.look === "cycle-street") continue;
  const at = ringOf([geometry.coordinates as number[]])[0]!;
  if (covered.at(at)) sources.push({ layer: String(properties.look), at, ring: [at], properties });
}
const { placed: standing, left: dropped } = placeObjects(sources, { kerbs, houses, trees, driven: (at) => gaps.inRoad(at, 1) || !!covered.at(at, (use) => use === "road" || use === "tram") && !covered.at(at, (use) => !DRIVEN.has(use)), furniture: map.furniture.map(({ kind, at }) => ({ kind, at: metres(at) })) });
// Paint: what the city's orthophoto shows today (city-map-trace-photo.py, city-map-trace-marks.py), else the older survey's own lines.
const paint = (rings: readonly Point2[][]): void => {
  for (const ring of rings) cutArea([ring], grid, (column, row, [cut]) => tileAt(column, row).m.push(packLine(cut!)));
  count("road paint", rings.length);
};
const linesOf = ({ geometry }: SurveyFeature): Point2[][] => ((geometry.type === "LineString" ? [geometry.coordinates] : geometry.coordinates) as number[][][]).map(ringOf);
const byHand = (TRACED[id] ?? []).map(ringOf), handed = lineIndex(byHand, 4), today = await features("paint_strokes");
for (const line of byHand) for (let i = 0; i + 1 < line.length; i++) paint(paintLine(line.slice(i, i + 2), "2"));
const streets = lineIndex(map.ways.filter(({ kind, points }) => kind !== "service" && DRIVABLE_WAYS.has(kind) && points.length > 1).map(({ points }) => points.map(metres)), 24);
const crowns = new Spots(), stones = lineIndex(kerbs, 12);
for (const at of trees) crowns.add(at, "");
const onRoad = (p: Point2): boolean => covered.at(p) ? !!covered.at(p, (use) => DRIVEN.has(use)) : !!streets.near(p, 9);
const traced = realPaint(today.flatMap((feature) => linesOf(feature).map((line) => ({ line, width: Number(feature.properties.look) }))), {
  road: (p) => !handed.near(p, .8) && onRoad(p),
  tree: (p, reach) => !!crowns.find(p, reach, (gap) => gap < reach), track: (p, reach) => trams.near(p, reach)?.at, kerb: (p, reach) => stones.near(p, reach)?.at,
});
count("traced lines that are no paint", today.length - traced.length);
paint(traced.map(({ line, width }) => ribbon(line, width / 2)));
const fields: Placed[] = [];
for (const { geometry, properties } of await features("paint_marks")) {
  const at = ringOf([geometry.coordinates as number[]])[0]!, kind = String(properties.look), heading = Number(properties.heading) * Math.PI / 180, size = properties.size as number[];
  const [long = 0, wide = 0] = size, cycle = kind === "cycle-street", shape = markShapes[kind as keyof typeof markShapes] as [number, number][][] | undefined;
  const reach = cycle ? [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([v = 0, u = 0]): [number, number] => [v * long / 2, u * wide / 2]) : [];
  // A cycle street's field and its long bicycle lie in the lane of one; a blue or red car at the kerb looks a little like them from above.
  if ((cycle || kind === "bicycle-long") && !cycleStreets.near(at, 12) || (cycle ? !layMark([reach], at, heading)[0]!.every((p) => !!covered.at(p, (use) => use === "road")) : !shape || !onRoad(at) || kind === "bicycle" && !!covered.at(at, (use) => use === "parking"))) { count("road signs off the road"); continue; }
  count("painted " + kind);
  if (cycle) fields.push({ kind: "cycle-field", at, yaw: heading - Math.PI / 2, detail: packField(size) });
  else paint(layMark(shape!, at, heading));
}
const coats = new AreaIndex<true>(), seen = new AreaIndex<true>();
for (const feature of await features("coloured_areas")) for (const [ring] of polygonsOf(feature)) {
  coats.add([ring!], true);
  cutArea([ring!], grid, (column, row, [cut]) => tileAt(column, row).c.push([+(feature.properties.look === "green"), ...packLine(cut!)]));
  count("coloured cycle lanes");
}
if (!today.length) {
  for (const feature of await features("be_fahrbahnmarkierunglinie")) for (const line of linesOf(feature)) paint(paintLine(line, String(feature.properties.fbl)));
  for (const feature of await features("bp_fahrbahnmarkierung_flaeche")) for (const [ring] of polygonsOf(feature)) paint(paintBarred(ring!));
}
// Nothing stands within a tram's width and 10 cm of its track, nor in the lane that cars really drive.
const offTrack = standing.filter((item) => !footprintSpots(item).some(({ at, room }) => trams.near(at, 1.43 + room)));
const filledRoads = new AreaIndex<true>();
for (const rings of gaps.road) filledRoads.add(rings, true);
const lanes = files?.traffic ? carLanes(id, files.traffic, metres) : [], drives = shiftRoads(lanes, covered, filledRoads), driveLines = moved(drives), cars = lineIndex(driveLines, 12);
const inWay = (p: Point2, room: number): boolean => !!cars.near(p, CAR_ROOM + room), { clear, inLane } = partLanes(offTrack, { inWay });
const spots = [...clear.filter(({ kind }) => kind !== "manhole" && kind !== "gully" && kind !== "lamp-wall").flatMap(footprintSpots), ...trees.map((at) => ({ at, room: .22 }))];
const shifted = shiftWalks(walks, { covered, houses, spots, roads: map.ways.filter(({ points }) => points.length > 1).map(({ points }) => points.map(metres)) });
const walkers = lineIndex(moved(shifted), 12), placed = clear.filter((item) => item.detail >= HUNG || !footprintSpots(item).some(({ at, room }) => walkers.near(at, .26 + room)));
trees.forEach((tree, i) => {
  if (!walkers.near(tree, .46) && !trams.near(tree, 1.65)) return;
  count("trees left out in a walker's or tram's way");
  replanted.set(i, null);
});
count("objects left out in a tram's way", standing.length - offTrack.length);
count("objects left out in a walker's way", clear.length - placed.length);
const transit = resolveCityTransit(berlinSociety()), blocked = new Spots(), block = (all: readonly ObjectSpot[]): void => { for (const { at, room } of all) blocked.add(at, "", room); };
block(spots);
// A place for a post on the pavement: clear of walkers, cars, trams, houses and all that stands there.
const roomy = (p: Point2, room: number): boolean => !covered.at(p, (use) => DRIVEN.has(use) || use === "cycle") && !walkers.near(p, room + .29) && !inWay(p, room) && !trams.near(p, room + 1.5)
  && !touchesHouse(houses, p, room + .1) && !blocked.find(p, 1.5, (gap, other) => gap < room + other + .25);
const clearSpot = (p: Point2): boolean => !!covered.at(p) && roomy(p, .05), laid = new AreaIndex<true>(), OFF_LIMITS: ReadonlySet<SurveyUse> = new Set([...DRIVEN, "cycle", "driveway"]);
for (const rings of gaps.walk) laid.add(rings, true);
const beside = moveBeside(inLane, { inWay, free: (p, room) => !!(covered.at(p) ?? laid.at(p)) && roomy(p, room)
  && [p, ...ringRound(p, room + .2)].every((q) => !gaps.inRoad(q, 0) && !coats.at(q) && !covered.at(q, (use) => OFF_LIMITS.has(use))) });
for (const { group } of beside.moved) for (const { kind } of group) count(kind + " moved out of a car's way");
for (const { kind } of beside.left.flat()) count(kind + " left out in a car's way");
const besideLane = beside.moved.flatMap(({ group }) => group), besideSpots = besideLane.filter(({ detail }) => detail < HUNG).flatMap(footprintSpots);
placed.push(...besideLane);
spots.push(...besideSpots);
block(besideSpots);
const stops = standStops((transit ? resolveRealTransitStops(map, transit, RESIDENT_SCALE).stops : []).filter(({ mode }) => mode === "bus" || mode === "tram")
  .map(({ key, placement }) => ({ key, shelter: placement.form === "shelter", at: metres(placement.center), facing: placement.facing, wait: metres(placement.walkAt) })), {
  covered, passed: (p, room) => !!walkers.near(p, room + .26),
  clear: (p, room) => !touchesHouse(houses, p, room) && !trams.near(p, room + 1.43) && !inWay(p, room) && !blocked.find(p, room + 1, (gap, other) => gap < room + other),
});
count("stops without a clear place", stops.left);
placed.push(...stops.placed);
spots.push(...stops.placed.flatMap(footprintSpots));
block(stops.placed.flatMap(footprintSpots));
const named = namePlates(map.ways.flatMap(({ name, kind, layer, points }) => name && !layer && DRIVABLE_WAYS.has(kind) && points.length > 1 ? [{ name, points: points.map(metres) }] : []), {
  measured: sources.filter(({ layer, properties }) => layer === "aa_verkehrszeichen" && bearsName(properties.vkz_zeiche)).map(({ at }) => at).filter(clearSpot),
  poles: placed.filter(({ kind, at }) => (kind === "mast" || kind.startsWith("lamp-") && kind !== "lamp-wall") && !placed.some((other) => other.kind === "sign" && other.at === at)).map(({ at }) => at),
  free: (p) => !!stones.near(p, 1.1) && clearSpot(p),
  hangs: (p) => !covered.at(p, (use) => DRIVEN.has(use)) && !touchesHouse(houses, p, .15) && !crowns.find(p, .4, (gap) => gap < .4),
});
Object.entries(named.counts).forEach(([what, n]) => count(what, n));
placed.push(...named.placed);
spots.push(...named.placed.filter(({ detail }) => detail % 2).flatMap(footprintSpots));
for (const feature of await features("parked_areas")) for (const rings of polygonsOf(feature)) seen.add(rings, true);
// Two kerbs a wide vehicle's own path brushes: bus 120 at the main station and an ambulance in Invalidenstrasse (metres from the city's origin).
const brushed = (id === "berlin" ? [[-1976, -846], [-1155, -1060]] : []).map(([x = 0, z = 0]) => ({ at: metres([x / CITY_UNIT, z / CITY_UNIT]), room: 3 }));
const parked = parkCars({ kerbs: raised, covered, seen, coats, houses, spots: [...spots, ...brushed, ...stops.placed.flatMap(stopKerb)], lines: [
  { points: trackLines, room: 1.45 }, { points: driveLines, room: 1.02 }, { points: byHand, room: .3 }, { points: moved(shifted, ({ kind }) => kind === "crossing"), room: .9 }, { points: moved(shifted), room: .4 },
] });
count("bicycles", fillRacks(placed, (p, room, rack) => !touchesHouse(houses, p, .22) && !crowns.find(p, 1, (gap) => gap < room + .22) && !walkers.near(p, room + .25) && !inWay(p, room) && !trams.near(p, room + 1.43)
  && !parked.hit(p, room, rack), parked.take));
for (const object of [...placed, ...parked.cars, ...fields]) {
  if (!(object.at[0] >= 0 && object.at[1] >= 0 && object.at[0] < grid.width && object.at[1] < grid.depth)) continue;
  const column = Math.floor(object.at[0] / TILE), row = Math.floor(object.at[1] / TILE), [kind, yaw, detail] = objectRow(object);
  const line = [kind, Math.round((object.at[0] - column * TILE) * 100), Math.round((object.at[1] - row * TILE) * 100), yaw];
  tileAt(column, row).o.push(detail ? [...line, detail] : line);
  count("object " + object.kind);
}

// The filled streets lie under the survey's own, so they come first in their tiles.
const under = new Map<string, number[][][]>(), over: typeof under = new Map(), filled = (use: SurveyUse, material: SurveyMaterial, all: readonly Rings[]) => all.map((rings) => ({ use, material, rings }));
for (const { use, material, rings } of [...filled("walk", "slabs", gaps.walk), ...filled("road", "asphalt", gaps.road), ...gaps.paved.map((area) => ({ use: "road" as const, ...area })), ...squares.map((area) => ({ use: "square" as const, ...area }))]) {
  count("square metres of " + use + " filled in with " + material, ringsArea(rings));
  // Tile edges cannot determine the direction of a street. Measure the continuous stretch before clipping.
  const course = use === "road" && material.endsWith("sett") ? runOf(rings[0]!) : undefined;
  cutArea(rings, grid, (column, row, cut) => {
    // Rows of slabs lie in the setts of the survey too.
    const key = column + "_" + row, layer = material === "stone-slabs" ? over : under, list = layer.get(key) ?? [];
    if (use === "square" && !tiles.get(key)?.a.length) return;
    list.push([[SURVEY_MATERIALS.indexOf(material), SURVEY_USES.indexOf(use), Math.min(3141, Math.round((course ?? runOf(cut[0]!)) * 1000))], ...cut.map(packLine)]);
    layer.set(key, list);
  });
}
for (const layer of [under, over]) for (const [key, list] of layer) {
  const [column = 0, row = 0] = key.split("_").map(Number), { a } = tileAt(column, row);
  if (layer === under) a.unshift(...list); else a.push(...list);
}
for (const line of gaps.kerbs) {
  if (line.every((p) => stones.near(p, 1.2))) continue;
  count("kerbs filled in");
  cutLine(line, grid, (column, row, cut) => tileAt(column, row).e.push([1, ...packLine(cut)]));
}

// Churchyards, parks and courtyards lie under all the survey has in a tile.
const yards = new Map<string, number[][][]>();
for (const feature of await features("yard_areas")) for (const rings of polygonsOf(feature)) {
  const [material, use] = yardGround(feature.properties);
  count("yard areas of " + material);
  cutArea(rings, grid, (column, row, cut) => {
    const name = column + "_" + row;
    if (tiles.get(name)?.a.length) yards.set(name, [...yards.get(name) ?? [], [[SURVEY_MATERIALS.indexOf(material), SURVEY_USES.indexOf(use), 0], ...cut.map(packLine)]]);
  });
}
const yardTrees = (await features("yard_trees")).map(({ geometry, properties }) => ({ at: ringOf([geometry.coordinates as number[]])[0]!, height: Number(properties.height) }))
  .filter(({ at }) => at[0] > 0 && at[1] > 0 && at[0] < grid.width && at[1] < grid.depth && !covered.at(at) && !gaps.inRoad(at, 0) && !touchesHouse(houses, at, 1) && !trams.near(at, 1.8) && !paths.near(at, .8));
count("yard trees", yardTrees.length);

const put = (letter: "w" | "t" | "r", samples: readonly Pick<Sample, "at" | "shift">[], margin: number): void => {
  for (const [name, grid] of shiftGrids(samples, TILE, margin)) {
    const tile = tiles.get(name);
    if (tile?.a.length) tile[letter] = packShift(grid);
  }
};
put("w", [...shifted, ...stops.waits], 0);
put("t", tracks, SHIFT_ROOM);
put("r", drives, 0);
if (process.env.SHIFT_DUMP) await writeFile(process.env.SHIFT_DUMP, JSON.stringify({ walks: shifted, tracks, drives }));

const out = join(home, "street"), names = [...tiles.keys()].sort((a, b) => {
  const [ac = 0, ar = 0] = a.split("_").map(Number), [bc = 0, br = 0] = b.split("_").map(Number);
  return ac - bc || ar - br;
});
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
const written = new Map(names.map((name) => {
  const tile = tiles.get(name)!, whole = { ...tile, a: [...yards.get(name) ?? [], ...tile.a] };
  return [name, Object.fromEntries(Object.entries(whole).filter(([, list]) => list.length)) as CitySurveyTileFile];
}));
const fromAfar = farTiles(written, TILE);
let bytes = 0, largest = 0, farBytes = 0;
for (const [name, file] of [...written, ...[...fromAfar].map(([name, tile]) => [FAR + name, tile] as const)]) {
  const text = JSON.stringify(file) + "\n";
  bytes += text.length;
  if (name.startsWith(FAR)) farBytes += text.length;
  largest = Math.max(largest, text.length);
  await writeFile(join(out, name + ".json"), text);
}
const index: CitySurveyIndexFile = { version: 1, unit: CITY_UNIT, tileSize: TILE_UNITS, origin: [left, near], tiles: [...names, ...[...fromAfar.keys()].map((name) => FAR + name)], stops: stops.keys, names: named.names, yardTrees: packYardTrees(yardTrees, TILE), trees: [...replanted].map(([i, at]) => at ? [i, Math.round(at[0] * 100), Math.round(at[1] * 100)] : [i]), sources: SOURCES };
await writeFile(join(home, "street.json"), JSON.stringify(index) + "\n");
console.log(report, dropped, parked.left, { tiles: names.length, farTiles: fromAfar.size, farMegabytes: +(farBytes / 1e6).toFixed(2), megabytes: +(bytes / 1e6).toFixed(2), largestKilobytes: Math.round(largest / 1e3) });
