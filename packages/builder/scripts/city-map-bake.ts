// Turns a city's OpenStreetMap download in .local/osm/<id>/ (scripts/city-map-fetch.ts) into its shipped map,
// packages/registry/cities/<id>/map.json, then keeps what settling its buildings changes beside it
// (city-map-settle.ts). Every rule here is general; the city's configuration (city.json) gives its origin and clip.
// Run it once after a fetch (docs/cities.md):
//   node --conditions=noopolis-source packages/builder/scripts/city-map-bake.ts <id>
import { readdir, readFile, writeFile } from "node:fs/promises";
import { cityProjection, parseCityAreas, parseCityDefinition } from "@noopolis/model";
import {
  MAP_ATTRIBUTION, CITY_MAP_VERSION, CITY_UNIT, BUILDING_USES, COVER_KINDS, MAP_QUANTUM,
  RAIL_KINDS, ROOF_SHAPES, STOP_KINDS, WAY_AREA, WAY_BRIDGE, WAY_KINDS, WAY_ONEWAY, WAY_PASSAGE, WAY_SIDING, WAY_TUNNEL,
  BARRIER_KINDS, FURNITURE_KINDS, WAY_CYCLE_LANE, WAY_SIDEWALK_LEFT, WAY_SIDEWALK_RIGHT, type FurnitureKind,
  encodeRun, type CityMapFile, type BuildingUse, type CoverKind, type RailKind, type StopKind, type WayKind,
} from "../src/worlds/engines/street/layout/city-map-format.ts";
import { centroid, clipLine, clipPolygon, convexHull, grow, pointInPolygon, signedArea, stitchRings, type P } from "./city-map-geometry.ts";

type Tags = Record<string, string>;
interface LatLon { lat: number; lon: number }
interface Member { type: string; ref: number; role: string; geometry?: LatLon[] }
interface Element { type: "node" | "way" | "relation"; id: number; tags?: Tags; lat?: number; lon?: number;
  nodes?: number[]; geometry?: LatLon[]; members?: Member[] }

const id = process.argv[2] ?? "";
const folder = new URL(`../../registry/cities/${id}/`, import.meta.url);
const city = parseCityDefinition(JSON.parse(await readFile(new URL("city.json", folder), "utf8")), id);
const areas = parseCityAreas(JSON.parse(await readFile(new URL("areas.geo.json", folder), "utf8")));
const raw = new URL(`../../../.local/osm/${id}/`, import.meta.url);
const target = new URL("map.json", folder);
const { project: projectLatLon } = cityProjection(city.map.origin);

const elements = new Map<string, Element>();
for (const file of (await readdir(raw)).filter((name) => name.endsWith(".json")))
  for (const element of (JSON.parse(await readFile(new URL(file, raw), "utf8")) as { elements: Element[] }).elements)
    elements.set(element.type + element.id, element);
const all = [...elements.values()];

const project = (g: LatLon): P => projectLatLon(g.lat, g.lon);
const line = (geometry: LatLon[] | undefined): P[] => (geometry ?? []).map(project);
const ring = (geometry: LatLon[] | undefined): P[] => {
  const points = line(geometry);
  return points.length > 1 && points[0]![0] === points.at(-1)![0] && points[0]![1] === points.at(-1)![1] ? points.slice(0, -1) : points;
};
const closed = (e: Element): boolean => !!e.nodes && e.nodes.length > 3 && e.nodes[0] === e.nodes.at(-1);
// A closed way's ring, or a multipolygon's outer and inner rings.
function areaRings(e: Element): { outer: P[][]; inner: P[][] } {
  if (e.type === "way") return closed(e) ? { outer: [ring(e.geometry)], inner: [] } : { outer: [], inner: [] };
  const parts = (role: string) => stitchRings((e.members ?? []).filter((m) => m.type === "way" && m.role === role && m.geometry)
    .map((m) => ({ nodes: m.geometry!.map((g) => g.lat + "," + g.lon), points: line(m.geometry) })));
  return { outer: parts("outer"), inner: parts("inner") };
}

// The clip: the extent area, or the hull of the named waterways and extra points grown by `grow` (Amsterdam: the
// Singelgracht ring closed along the IJ, grown to take in its outer quay).
function clipOutline(): P[] {
  const { clip } = city.map;
  if (clip === "extent") {
    const extent = areas.features.find((f) => f.properties.role === "extent");
    if (extent?.geometry.type !== "Polygon") throw Error("cities/" + id + " clips to its extent but areas.geo.json has none.");
    return (extent.geometry.coordinates[0] ?? []).slice(0, -1).map(([lon, lat]) => projectLatLon(lat, lon));
  }
  const ringWater = all.filter((e) => e.type === "way" && e.tags?.["waterway"] && clip.hull.waterways.includes(e.tags["name"] ?? ""));
  const extra: P[] = clip.hull.points.map(([lat, lon]) => projectLatLon(lat, lon));
  return grow(convexHull([...ringWater.flatMap((e) => line(e.geometry)), ...extra]), clip.hull.grow);
}
const outline = clipOutline();
const within = (p: P): boolean => pointInPolygon(p, outline);
const xs = outline.map((p) => p[0]), zs = outline.map((p) => p[1]);

const names: string[] = [], nameIndex = new Map<string, number>();
const nameOf = (name: string | undefined): number => {
  if (!name) return -1;
  let index = nameIndex.get(name);
  if (index === undefined) nameIndex.set(name, (index = names.push(name) - 1));
  return index;
};
const ccw = (points: P[], outer: boolean): P[] => (signedArea(points) > 0) === outer ? points : [...points].reverse();
const metres = (value: string | undefined): number | undefined => {
  const parsed = Number.parseFloat((value ?? "").replace(",", "."));
  return Number.isFinite(parsed) ? parsed : undefined;
};

function buildingUse(t: Tags): BuildingUse {
  const b = t["building"] ?? t["building:part"] ?? "";
  if (b === "houseboat" || b === "boat" || b === "ship") return "houseboat";
  if (["church", "chapel", "cathedral", "synagogue", "mosque"].includes(b) || t["amenity"] === "place_of_worship") return "church";
  if (b === "train_station" || b === "transportation") return "station";
  if (["ruins", "construction"].includes(b)) return "ruin";
  if (["public", "civic", "government", "school", "university", "college", "museum", "hospital", "kindergarten",
    "fire_station", "library", "theatre"].includes(b) || t["historic"] === "castle") return "civic";
  if (["commercial", "retail", "office", "hotel", "kiosk", "supermarket"].includes(b)) return "shop";
  if (["industrial", "service", "shed", "garage", "garages", "roof", "warehouse", "greenhouse", "parking"].includes(b)) return "works";
  return "house";
}
function roofShape(t: Tags): number {
  const shape = (t["roof:shape"] ?? "").replace("half-hipped", "hipped").replace("quadruple_saltbox", "hipped");
  const index = ROOF_SHAPES.indexOf(shape as never);
  return index < 0 ? 0 : index;
}
function heights(t: Tags, use: BuildingUse, areaUnits = 0, hasCourtyard = false, aspect = 1, seed = 0): [top: number, base: number] {
  const levels = metres(t["building:levels"]), roofLevels = metres(t["roof:levels"]) ?? 0;
  let fallback = use === "houseboat" ? 3 : use === "works" ? 5 : use === "church" ? 22 : use === "station" ? 15 : 12;
  if (metres(t["height"]) === undefined && levels === undefined && (use === "house" || use === "shop" || use === "civic")) {
    const sqm = areaUnits * CITY_UNIT * CITY_UNIT;
    const step = (seed % 5) * 0.9;
    if (use === "civic") fallback = 16 + (seed % 4) * 1.2;
    else if (sqm < 25) fallback = 4.5 + (seed % 3) * 0.8;
    else if (hasCourtyard || sqm >= 340) fallback = 17 + (seed % 5) * 1.2;
    else if (sqm <= 85 && aspect <= 1.6 && seed % 4 === 0) fallback = 16 + (seed % 5) * 1.4;
    else fallback = 11 + step;
  }
  const top = metres(t["height"]) ?? (levels !== undefined ? (levels + roofLevels) * 3.1 + 1 : fallback);
  const minLevel = metres(t["building:min_level"]);
  const base = metres(t["min_height"]) ?? (minLevel !== undefined ? minLevel * 3.1 : t["building"] === "roof" ? Math.max(0, top - 1) : 0);
  return [Math.round(top * 10), Math.round(Math.min(base, top - .5) * 10)];
}

const file: CityMapFile = {
  version: CITY_MAP_VERSION, attribution: MAP_ATTRIBUTION, unit: CITY_UNIT, origin: city.map.origin,
  outline: [], bounds: [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)].map((v) => Math.round(v)),
  names,
  buildings: { rings: [], use: [], roof: [], height: [], base: [], year: [], named: [], outline: [], partOf: [] },
  water: { rings: [] }, cover: { kind: [], name: [], rings: [] }, canals: { name: [], points: [] },
  ways: { kind: [], flags: [], layer: [], name: [], width: [], lanes: [], points: [] },
  rails: { kind: [], flags: [], points: [] }, trees: [], stops: { kind: [], name: [], points: [] },
  furniture: { kind: [], points: [] }, barriers: { kind: [], points: [] },
};
encodeRun(outline, file.outline);

// Buildings. An outline with parts (Simple 3D Buildings) is kept as an undrawn outline that carries the name, and
// its parts draw it, so a church shows its tower and the station its halls.
// A building under the street (a metro station's hall) is left out: drawn, it would stand over the houses above it.
// Above-ground buildings that also declare underground levels (like Firenze SMN) are kept.
const underground = (t: Tags): boolean =>
  (t["location"] === "underground" && !((metres(t["building:levels"]) ?? 0) > 0)) || (Number.parseInt(t["layer"] ?? "0", 10) || 0) < 0;
const parts = all.filter((e) => e.tags?.["building:part"] && e.tags["building:part"] !== "no" && closed(e) && !underground(e.tags));
const shells = all.filter((e) => e.tags?.["building"] && e.tags["building"] !== "no" && !e.tags["building:part"] && !underground(e.tags));
// Named bridges that carry unnamed buildings (like Ponte Vecchio's shops) become the outline owning those buildings.
const bridgeShells: Element[] = [];
const bridgeOwned = new Map<Element, Element>();
for (const e of all) {
  if (e.type === "node" || !e.tags || e.tags["man_made"] !== "bridge" || !e.tags["name"]) continue;
  const main = areaRings(e).outer[0];
  if (!main || main.length < 3 || !within(centroid(main))) continue;
  const hosted = shells.filter((s) => !s.tags?.["name"] && areaRings(s).outer.some((r) => r.length > 2 && pointInPolygon(centroid(r), main)));
  if (hosted.length > 0) {
    bridgeShells.push(e);
    for (const h of hosted) bridgeOwned.set(h, e);
  }
}
const partShell = new Map<Element, Element>();
const shellRings = new Map(shells.map((e) => [e, areaRings(e).outer[0]] as const));
for (const part of parts) {
  const c = centroid(ring(part.geometry));
  // The smallest shell holding it: a large outline may hold the building the part belongs to as well.
  const size = (e: Element): number => Math.abs(signedArea(shellRings.get(e) ?? []));
  const shell = shells.filter((e) => { const main = shellRings.get(e); return !!main && pointInPolygon(c, main); })
    .reduce<Element | undefined>((best, e) => !best || size(e) < size(best) ? e : best, undefined);
  if (shell) partShell.set(part, shell);
}
for (const [child, bridge] of bridgeOwned) partShell.set(child, bridge);
const outlined = new Set([...partShell.values(), ...bridgeShells]), shellIndex = new Map<Element, number>();
let buildingCount = 0;
for (const e of [...bridgeShells, ...shells, ...parts]) {
  const { outer, inner } = areaRings(e);
  const main = outer[0];
  if (!main || main.length < 3) continue;
  const shell = partShell.get(e);
  if (!within(centroid(main)) || (shell && !shellIndex.has(shell))) continue;
  const isBridge = bridgeShells.includes(e);
  const own = isBridge ? "shop" : buildingUse(e.tags!);
  const use = shell && (e.tags!["building:part"] === "yes" || own === "house") && !bridgeShells.includes(shell) ? buildingUse(shell.tags!) : own;
  for (const piece of outer) {
    if (piece.length < 3) continue;
    const holes = inner.filter((hole) => hole.length > 2 && pointInPolygon(hole[0]!, piece));
    const pieceArea = Math.abs(signedArea(piece));
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [px, pz] of piece) { minX = Math.min(minX, px); maxX = Math.max(maxX, px); minZ = Math.min(minZ, pz); maxZ = Math.max(maxZ, pz); }
    const dx = Math.max(0.1, maxX - minX), dz = Math.max(0.1, maxZ - minZ), aspect = Math.max(dx / dz, dz / dx);
    const [top, base] = isBridge ? [120, 0] : heights(e.tags!, use, pieceArea, holes.length > 0, aspect, Math.abs(e.id));
    file.buildings.rings.push(1 + holes.length);
    encodeRun(ccw(piece, true), file.buildings.rings);
    for (const hole of holes) encodeRun(ccw(hole, false), file.buildings.rings);
    file.buildings.use.push(BUILDING_USES.indexOf(use));
    file.buildings.roof.push(roofShape(e.tags!));
    file.buildings.height.push(top);
    file.buildings.base.push(base);
    file.buildings.year.push(Number.parseInt(/\d{4}/.exec(e.tags!["start_date"] ?? shell?.tags?.["start_date"] ?? "")?.[0] ?? "0", 10));
    if (e.tags!["name"] && piece === main) file.buildings.named.push(buildingCount, nameOf(e.tags!["name"]));
    if (piece === main && outlined.has(e)) {
      shellIndex.set(e, buildingCount);
      file.buildings.outline.push(buildingCount);
    }
    if (shell) file.buildings.partOf.push(buildingCount, shellIndex.get(shell)!);
    buildingCount++;
  }
}

// Water and land cover, clipped to the outline.
function pushArea(rings: number[], e: Element): boolean {
  const { outer, inner } = areaRings(e);
  let pushed = false;
  for (const shell of outer) {
    const clipped = clipPolygon(ccw(shell, true), outline);
    if (clipped.length < 3 || Math.abs(signedArea(clipped)) < .5) continue;
    const holes = inner.filter((hole) => hole.length > 2 && pointInPolygon(hole[0]!, shell))
      .map((hole) => clipPolygon(ccw(hole, true), outline)).filter((hole) => hole.length > 2);
    rings.push(1 + holes.length);
    encodeRun(clipped, rings);
    for (const hole of holes) encodeRun(ccw(hole, false), rings);
    pushed = true;
  }
  return pushed;
}
const isWater = (t: Tags): boolean => t["natural"] === "water" || t["waterway"] === "riverbank" || t["landuse"] === "basin";
for (const e of all) if (e.tags && e.type !== "node" && isWater(e.tags)) pushArea(file.water.rings, e);

function coverKind(t: Tags): CoverKind | null {
  if (t["building"] || isWater(t)) return null;
  if (t["man_made"] === "bridge") return "bridge";
  if (t["man_made"] === "pier") return "pier";
  if (t["railway"] === "platform" || t["public_transport"] === "platform") return "platform";
  if (t["place"] === "square" || t["area:highway"] || (t["highway"] === "pedestrian" && t["area"] === "yes")) return "square";
  if (t["amenity"] === "parking" && (t["parking"] ?? "surface") === "surface") return "parking";
  if (t["leisure"] === "playground") return "playground";
  if (t["leisure"] === "pitch") return "pitch";
  if (t["landuse"] === "flowerbed" || t["man_made"] === "planter") return "flowerbed";
  if (t["landuse"] === "forest" || ["wood", "scrub", "shrubbery"].includes(t["natural"] ?? "")) return "trees";
  if (t["leisure"] === "garden") return "garden";
  if (["park", "dog_park"].includes(t["leisure"] ?? "") || ["grass", "meadow", "village_green", "recreation_ground"].includes(t["landuse"] ?? "") ||
    t["natural"] === "grassland") return "grass";
  if (t["landuse"] === "construction") return "construction";
  return null;
}
const covers = all.flatMap((e) => {
  const kind = e.tags && e.type !== "node" ? coverKind(e.tags) : null;
  return kind && (e.type === "relation" || closed(e)) ? [{ e, kind: COVER_KINDS.indexOf(kind) }] : [];
}).sort((a, b) => a.kind - b.kind);
for (const { e, kind } of covers) {
  const before = file.cover.rings.length;
  if (!pushArea(file.cover.rings, e)) continue;
  // pushArea may write several outer rings; each is a cover of its own.
  let count = 0;
  for (let i = before; i < file.cover.rings.length; count++) {
    const rings = file.cover.rings[i++]!;
    for (let r = 0; r < rings; r++) i += 1 + file.cover.rings[i]! * 2;
  }
  for (let n = 0; n < count; n++) {
    file.cover.kind.push(kind);
    file.cover.name.push(nameOf(e.tags!["name"]));
  }
}
// Open linear railway platforms (common in Italian stations like Firenze SMN): buffer into platform island polygons.
const platformKind = COVER_KINDS.indexOf("platform");
for (const e of all) {
  if (e.type !== "way" || closed(e) || !e.tags || e.tags["railway"] !== "platform" || e.tags["tram"] === "yes") continue;
  const pts = line(e.geometry);
  if (pts.length < 2) continue;
  const half = 2.6 / CITY_UNIT;
  const left: P[] = [], right: P[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)]!, b = pts[Math.min(pts.length - 1, i + 1)]!;
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len, nz = dx / len;
    left.push([pts[i]![0] + nx * half, pts[i]![1] + nz * half]);
    right.push([pts[i]![0] - nx * half, pts[i]![1] - nz * half]);
  }
  const poly = clipPolygon(ccw([...left, ...right.reverse()], true), outline);
  if (poly.length < 3 || Math.abs(signedArea(poly)) < 1) continue;
  file.cover.rings.push(1);
  encodeRun(poly, file.cover.rings);
  file.cover.kind.push(platformKind);
  file.cover.name.push(nameOf(e.tags["ref"] ? "Binario " + e.tags["ref"] : e.tags["name"]));
}
for (const e of all) {
  const w = e.type === "way" ? e.tags?.["waterway"] : undefined;
  if ((w !== "canal" && w !== "river") || e.tags?.["tunnel"]) continue;
  for (const run of clipLine(line(e.geometry), outline)) {
    file.canals.name.push(nameOf(e.tags!["name"]));
    encodeRun(run, file.canals.points);
  }
}

// Ways and rails, cut to the outline.
function wayKind(t: Tags): WayKind | null {
  const h = t["highway"] ?? "";
  if (/^(trunk|primary|secondary|tertiary)(_link)?$/.test(h)) return "main";
  if (["residential", "unclassified", "living_street"].includes(h)) return "street";
  if (h === "service") return "service";
  if (h === "pedestrian") return "pedestrian";
  if (["footway", "path", "track", "bridleway"].includes(h)) return "footway";
  if (h === "steps") return "steps";
  if (h === "cycleway") return "cycleway";
  if (h === "busway") return "busway";
  return null;
}
const layered = (t: Tags): number => Math.max(-3, Math.min(3, Number.parseInt(t["layer"] ?? "0", 10) || 0));
for (const e of all) {
  const kind = e.type === "way" && e.tags && !e.tags["indoor"] && e.tags["area"] !== "yes" ? wayKind(e.tags) : null;
  if (!kind) continue;
  const t = e.tags!;
  const oneway = t["oneway"] === "yes" || t["oneway"] === "-1" || t["junction"] === "roundabout";
  const sidewalk = t["sidewalk"] ?? t["sidewalk:both"] ?? "";
  const sides = (["both", "left"].includes(sidewalk) || t["sidewalk:left"] === "yes" ? WAY_SIDEWALK_LEFT : 0) |
    (["both", "right"].includes(sidewalk) || t["sidewalk:right"] === "yes" ? WAY_SIDEWALK_RIGHT : 0);
  const cycleLane = /lane|track/.test(t["cycleway"] ?? t["cycleway:both"] ?? t["cycleway:right"] ?? t["cycleway:left"] ?? "") ? WAY_CYCLE_LANE : 0;
  const flags = (t["bridge"] && t["bridge"] !== "no" ? WAY_BRIDGE : 0) | (t["tunnel"] === "building_passage" || t["covered"] === "yes" ? WAY_PASSAGE :
    t["tunnel"] && t["tunnel"] !== "no" ? WAY_TUNNEL : 0) | (oneway ? WAY_ONEWAY : 0) | sides | cycleLane;
  const points = line(e.geometry);
  if (t["oneway"] === "-1") points.reverse();
  for (const run of clipLine(points, outline)) {
    file.ways.kind.push(WAY_KINDS.indexOf(kind));
    file.ways.flags.push(flags);
    file.ways.layer.push(layered(t));
    file.ways.name.push(nameOf(t["name"]));
    file.ways.width.push(Math.round((metres(t["width"]) ?? 0) * 10));
    file.ways.lanes.push(Math.min(9, Number.parseInt(t["lanes"] ?? "0", 10) || 0));
    encodeRun(run, file.ways.points);
  }
}
void WAY_AREA;
for (const e of all) {
  const r = e.type === "way" ? e.tags?.["railway"] ?? "" : "";
  const kind: RailKind | null = r === "rail" || r === "light_rail" ? "rail" : r === "tram" ? "tram" : r === "subway" ? "metro" : null;
  if (!kind) continue;
  const t = e.tags!;
  const flags = (t["bridge"] && t["bridge"] !== "no" ? WAY_BRIDGE : 0) | (t["tunnel"] && t["tunnel"] !== "no" ? WAY_TUNNEL : 0) |
    (t["service"] ? WAY_SIDING : 0);
  for (const run of clipLine(line(e.geometry), outline)) {
    file.rails.kind.push(RAIL_KINDS.indexOf(kind));
    file.rails.flags.push(flags);
    encodeRun(run, file.rails.points);
  }
}

// Trees: mapped trees, and tree rows planted every 3.5 units.
const trees: P[] = [];
for (const e of all) {
  if (e.type === "node" && e.tags?.["natural"] === "tree") trees.push(project(e as LatLon));
  if (e.type === "way" && e.tags?.["natural"] === "tree_row") {
    const row = line(e.geometry);
    for (let i = 0; i + 1 < row.length; i++) {
      const [a, b] = [row[i]!, row[i + 1]!], steps = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3.5));
      for (let s = 0; s < steps; s++) trees.push([a[0] + (b[0] - a[0]) * s / steps, a[1] + (b[1] - a[1]) * s / steps]);
    }
  }
}
encodeRun(trees.filter(within).sort((a, b) => a[1] - b[1] || a[0] - b[0]), file.trees);

// Stops: one per name and kind, at the mean of its mapped positions.
function stopKind(t: Tags): StopKind | null {
  if (t["railway"] === "station" && t["station"] === "subway") return "metro";
  if (t["railway"] === "station" || t["railway"] === "halt") return "station";
  if (t["railway"] === "tram_stop") return "tram";
  if (t["highway"] === "bus_stop") return "bus";
  if (t["amenity"] === "ferry_terminal") return "ferry";
  return null;
}
const stops = new Map<string, { kind: StopKind; name: string; points: P[] }>();
for (const e of all) {
  const kind = e.type === "node" && e.tags?.["name"] ? stopKind(e.tags) : null;
  if (!kind) continue;
  const p = project(e as LatLon), key = kind + "/" + e.tags!["name"];
  if (!within(p)) continue;
  const stop = stops.get(key) ?? { kind, name: e.tags!["name"]!, points: [] };
  stop.points.push(p);
  stops.set(key, stop);
}
for (const stop of [...stops.values()].sort((a, b) => a.name.localeCompare(b.name) || a.kind.localeCompare(b.kind))) {
  file.stops.kind.push(STOP_KINDS.indexOf(stop.kind));
  file.stops.name.push(nameOf(stop.name));
  encodeRun([centroid(stop.points)], file.stops.points);
}

// Street furniture and land barriers.
function furnitureKind(t: Tags): number {
  const kind: FurnitureKind | null = t["highway"] === "street_lamp" ? "lamp" : t["amenity"] === "bench" ? "bench" :
    t["barrier"] === "bollard" ? "bollard" : t["amenity"] === "bicycle_parking" ? "bike-rack" : t["amenity"] === "waste_basket" ? "bin" :
    t["highway"] === "crossing" ? "crossing" : t["highway"] === "traffic_signals" ? "signals" : null;
  return kind ? FURNITURE_KINDS.indexOf(kind) : -1;
}
const furniture: { kind: number; at: P }[] = [];
for (const e of all) {
  const kind = e.type === "node" && e.tags ? furnitureKind(e.tags) : -1, at = kind >= 0 ? project(e as LatLon) : null;
  if (at && within(at)) furniture.push({ kind, at });
}
// When OSM street_lamp coverage is sparse, place procedural lamps along mapped streets and squares during bake.
const lampKind = FURNITURE_KINDS.indexOf("lamp");
const mappedLamps = furniture.filter((item) => item.kind === lampKind).length;
if (mappedLamps < file.ways.kind.length / 4) {
  const seenCell = new Set<string>();
  const keyOf = (p: P): string => Math.round(p[0] / 8) + "," + Math.round(p[1] / 8);
  for (const item of furniture) if (item.kind === lampKind) seenCell.add(keyOf(item.at));
  for (const e of all) {
    if (e.type !== "way" || !e.tags) continue;
    const wk = wayKind(e.tags);
    if (!wk || !["main", "street", "pedestrian"].includes(wk) || e.tags["tunnel"]) continue;
    const pts = line(e.geometry);
    let carry = 4;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i]!, b = pts[i + 1]!, dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
      if (len < 0.5) continue;
      const nx = -dz / len, nz = dx / len, offset = wk === "main" ? 2.4 : 1.5;
      for (let d = carry; d < len; d += 12) {
        const side = Math.round(d) % 2 === 0 ? 1 : -1;
        const p: P = [a[0] + (dx / len) * d + nx * offset * side, a[1] + (dz / len) * d + nz * offset * side];
        const k = keyOf(p);
        if (within(p) && !seenCell.has(k)) {
          seenCell.add(k);
          furniture.push({ kind: lampKind, at: p });
        }
      }
      carry = (carry + len) % 12;
    }
  }
}
furniture.sort((a, b) => a.kind - b.kind || a.at[1] - b.at[1] || a.at[0] - b.at[0]);
file.furniture.kind = furniture.map((item) => item.kind);
encodeRun(furniture.map((item) => item.at), file.furniture.points);
for (const e of all) {
  const b = e.type === "way" ? e.tags?.["barrier"] ?? "" : "";
  const kind = (BARRIER_KINDS as readonly string[]).indexOf(b === "retaining_wall" ? "wall" : b === "guard_rail" ? "railing" : b);
  if (kind < 0) continue;
  for (const run of clipLine(line(e.geometry), outline)) {
    file.barriers.kind.push(kind);
    encodeRun(run, file.barriers.points);
  }
}

const json = JSON.stringify(file);
await writeFile(target, json + "\n");
console.log(`buildings ${buildingCount}, water ${file.water.rings.length}, cover ${file.cover.kind.length}, ways ${file.ways.kind.length}, ` +
  `rails ${file.rails.kind.length}, trees ${trees.length}, stops ${stops.size}, furniture ${furniture.length}, barriers ${file.barriers.kind.length}, ${(json.length / 1e6).toFixed(2)} MB, quantum 1/${MAP_QUANTUM}`);
await (await import("./city-map-settle.ts")).settle(id);
