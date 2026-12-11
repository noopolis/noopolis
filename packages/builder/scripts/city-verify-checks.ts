// The real-city fidelity checklist (docs/city-fidelity.md) checked by machine where a machine can: each line passes or
// fails with what it measured; what only a person can judge is listed for a screenshot, and the browser budgets for
// a browser run. scripts/city-verify.ts prints it; city-verify.test.ts holds Amsterdam to it.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import {
  CITY_UNIT, MAX_WORLD_UTF8_BYTES, applyBlueprint, climatePreset, compileProject, emptySociety, entryRef, insideRing, layoutRegistry,
  parseRegistryIndex, utf8ByteLength, validateSociety, type Society,
} from "@noopolis/model";
import registry from "@noopolis/registry/registry.json" with { type: "json" };
import { liveSessionFiles } from "../src/simulation/live/index.ts";
import { registryDocument } from "../src/simulation/catalog/index.ts";
import { footprintOverlap } from "../src/worlds/shared/layout/footprint-overlap.ts";
import { ringArea } from "../src/worlds/shared/layout/footprint-geometry.ts";
import { skippedBuilding } from "../src/worlds/engines/street/three/city-backdrop-buildings.ts";
import { BackdropIndex } from "../src/worlds/engines/street/three/city-backdrop-index.ts";
import { homeFinish } from "../src/worlds/engines/street/layout/city-home-finishes.ts";
import { landmarkBuilders } from "../src/worlds/engines/street/layout/city-landmark-builders.ts";
import { cityMap, decodeCityMap, type CityMap, type MapBuilding, type MapRings } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { CITY_MAP_VERSION } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { typologyOf } from "../src/worlds/engines/street/layout/city-map-homes.ts";
import { mapLandmark } from "../src/worlds/engines/street/layout/city-map-landmarks.ts";
import { cityMapLayout } from "../src/worlds/engines/street/layout/city-map-layout.ts";
import { WayIndex } from "../src/worlds/engines/street/layout/city-map-network.ts";
import { nightWindowFronts } from "../src/worlds/engines/street/layout/city-map-night-windows.ts";
import { lineIndex } from "../src/worlds/engines/street/layout/city-map-plane.ts";
import { SLIVER } from "../src/worlds/engines/street/layout/city-map-settle.ts";
import { cityMapSettlement } from "../src/worlds/engines/street/layout/city-map-settled-bake.ts";
import { simplifiedWays } from "../src/worlds/engines/street/layout/city-map-simplify.ts";
import { grandStation } from "../src/worlds/engines/street/layout/city-map-station.ts";
import { cityMapScene } from "../src/worlds/engines/street/layout/city-map-scene.ts";
import { auditSceneStops } from "../src/worlds/engines/street/layout/city-stop-audit.ts";
import { passingTrains } from "../src/worlds/engines/street/layout/city-map-trains.ts";
import { tramLine } from "../src/worlds/engines/street/layout/city-map-trams.ts";
import { cityById, type City } from "../src/worlds/engines/street/layout/city-registry.ts";
import { cityMapFiles } from "#city-maps";
import type { CityMapFiles, SettledBuilding, SettledMap } from "../src/worlds/engines/street/layout/city-map-settled.ts";
import { isPaged, loadWorkingMap } from "../src/worlds/engines/street/layout/city-paged.ts";
import { decodeOverview, type CityOverviewFile } from "../src/worlds/engines/street/layout/city-overview-format.ts";
import { pageAt, pageBox, pagesInBox } from "../src/worlds/engines/street/layout/city-pages.ts";

export type CheckStatus = "pass" | "fail" | "human" | "browser";
export interface Check { section: string; label: string; status: CheckStatus; detail?: string }

const folderOf = (id: string): URL => new URL(`../../registry/cities/${id}/`, import.meta.url);

/** The browser tests that hold a city to the load budgets, when it has them. */
export const budgetTests = (id: string): string[] =>
  [`${id}-load-budget-browser.test.ts`, `${id}-long-tasks-browser.test.ts`].map((name) => new URL(name, import.meta.url).pathname);

/** Loads what verifyCity checks: a paged city's working map for its reference society (else an empty one). */
export async function loadVerifiedCity(id: string): Promise<void> {
  const city = cityById(id);
  if (!isPaged(city)) return;
  const project = referenceSociety(city) ?? emptySociety(city.definition.name);
  if (!referenceSociety(city)) applyBlueprint(project, project, city.definition.layout);
  await loadWorkingMap(city, project);
}

/** Every check of a city, in the checklist's order (after loadVerifiedCity). */
export function verifyCity(id: string): Check[] {
  const checks: Check[] = [];
  const check = (section: string, label: string, ok: boolean, detail?: string): void => {
    checks.push({ section, label, status: ok ? "pass" : "fail", ...(detail !== undefined && { detail }) });
  };
  const human = (section: string, label: string): void => { checks.push({ section, label, status: "human" }); };
  let city: City;
  try { city = cityById(id); } catch (error) {
    check("Map", "city.json and areas.geo.json parse and the city is registered", false, String(error));
    return checks;
  }
  check("Map", "city.json and areas.geo.json parse and the city is registered", true);
  mapChecks(id, city, check);
  const map = cityMap(id);
  const project = referenceSociety(city);
  look(city, check, human);
  landmarks(city, map, check, human);
  interiors(city, map, check, human);
  transport(city, map, project, check, human);
  // Budgets.
  if (project) {
    const files = compileProject(project, liveSessionFiles);
    const session = Object.entries(files).find(([name]) => name.endsWith("live-session.json"))?.[1];
    const { world, warnings } = JSON.parse(String(session)) as { world: string; warnings: string[] };
    const simfile = String(files[world.startsWith("preview/") ? world : "preview/" + world] ?? files[world] ?? "");
    const bytes = utf8ByteLength(simfile);
    check("Budgets", "the reference society's Simfile is under 1 MB with no warnings", bytes > 0 && bytes <= MAX_WORLD_UTF8_BYTES && !warnings.length,
      bytes + " bytes, " + warnings.length + " warnings");
  }
  const tests = budgetTests(id).filter((file) => existsSync(file));
  checks.push({ section: "Budgets", label: "first map under 0.7 s, first live tick under 1.5 s, no task over 50 ms (static build)",
    status: tests.length === 2 ? "browser" : "fail", detail: tests.length === 2 ? tests.map((file) => file.split("/").at(-1)).join(", ")
      : "add " + id + "-load-budget-browser.test.ts and " + id + "-long-tasks-browser.test.ts beside this script" });
  human("Budgets", "screenshots before and after for every section");
  return checks;
}

type Add = (section: string, label: string, ok: boolean, detail?: string) => void;
type Human = (section: string, label: string) => void;

// A paged city's pages and overview: each under its budget, and every district on a baked page.
function pageChecks(id: string, city: City, check: Add): void {
  const pages = city.definition.map.pages!, folder = new URL("pages/", folderOf(id));
  const sizes = existsSync(folder) ? readdirSync(folder).map((name) => statSync(new URL(name, folder)).size) : [];
  const largest = Math.max(0, ...sizes), total = sizes.reduce((sum, size) => sum + size, 0);
  check("Map", "baked once in pages, each under its size budget", sizes.length > 0 && largest <= pages.maxBytes,
    sizes.length + " pages, " + (total / 1e6).toFixed(1) + " MB, the largest " + (largest / 1e6).toFixed(2) + " MB of " + (pages.maxBytes / 1e6).toFixed(2) + " MB");
  const file = new URL("overview.json", folderOf(id)), size = existsSync(file) ? statSync(file).size : 0;
  check("Map", "an overview of the whole city under its size budget", size > 0 && size <= pages.overviewBytes,
    (size / 1e6).toFixed(2) + " MB of " + (pages.overviewBytes / 1e6).toFixed(2) + " MB");
  if (!size) return;
  const overview = decodeOverview(JSON.parse(readFileSync(file, "utf8")) as CityOverviewFile);
  const onPage = (at: readonly [number, number]): boolean => [...overview.pages.keys()].some((key) => {
    const [l, r, n, f] = pageBox(overview.grid, ...pageAt(key));
    return at[0] >= l && at[0] < r && at[1] >= n && at[1] < f;
  });
  const districts = city.areas.filter((area) => area.role === "district"), missing = districts.filter((area) => !onPage(area.at));
  check("Map", "every district on a baked page", districts.length > 0 && !missing.length, missing.map((area) => area.name).join(", ") || districts.length + " districts");
  check("Map", "the overview draws the city's blocks and towers", overview.blocks.length > 0 && overview.towers.length > 0,
    overview.blocks.length + " blocks, " + overview.towers.length + " towers");
}

// A paged city keeps the whole city's settlement (city-map-settle-pages.ts): its working map, cut off from the pages
// beyond it, works out a little else along its edge, where buildings once settled against those pages now stand alone.
function settlementOfPages(files: CityMapFiles, own: SettledMap, check: Add): void {
  const text = (changes: readonly SettledBuilding[]): Map<number, string> => new Map(changes.map((change) => [change.index, JSON.stringify(change)]));
  const kept = text(files.settled.changes), fresh = text(own.changes);
  const differ = [...new Set([...kept.keys(), ...fresh.keys()])].filter((index) => kept.get(index) !== fresh.get(index));
  check("Map", "the kept settlement is the whole city's; the working map's own differs in at most 1 building in 1000",
    files.settled.buildings === own.buildings && differ.length * 1000 <= own.buildings, differ.length + " of " + own.buildings + " buildings differ");
}

function mapChecks(id: string, city: City, check: Add): void {
  if (isPaged(city)) pageChecks(id, city, check);
  else {
    const file = new URL("map.json", folderOf(id)), size = existsSync(file) ? statSync(file).size : 0;
    check("Map", "baked once, under its size budget", size > 0 && size <= city.definition.map.maxBytes,
      (size / 1e6).toFixed(2) + " MB of " + (city.definition.map.maxBytes / 1e6).toFixed(2) + " MB");
  }
  const files = cityMapFiles(id);
  if (!files) return void check("Map", "the baked map loads", false);
  const { map: raw } = files;
  check("Map", "the bake's format, scale and origin match the city", raw.version === CITY_MAP_VERSION && raw.unit === CITY_UNIT
    && raw.origin[0] === city.definition.map.origin[0] && raw.origin[1] === city.definition.map.origin[1]);
  const historical = city.definition.era === "ancient";
  check("Map", historical ? "historical map attribution kept" : "OpenStreetMap attribution kept (ODbL)",
    historical ? raw.attribution.trim().length > 0 : /OpenStreetMap/.test(raw.attribution), raw.attribution);
  if (isPaged(city)) settlementOfPages(files, cityMapSettlement(id), check);
  else check("Map", "the kept settlement is the one the map works out", JSON.stringify(files.settled) === JSON.stringify(cityMapSettlement(id)));
  const map = cityMap(id), drawn = map.buildings.filter((b) => !b.outline && !b.hidden);
  check("Map", "every building has a height, none drawn underground", drawn.length > 0 && drawn.every((b) => b.top > 0 && b.base >= 0),
    drawn.length + " buildings");
  const overlapping = overlaps(map);
  check("Map", "no overlapping buildings (zero overlaps)", overlapping.length === 0, overlapping.slice(0, 3).join("; ") || "0 overlaps");
  const kinds = new Set(map.ways.map((way) => way.kind));
  const needsCycleway = !historical && (city.definition.transport.tram || !!city.definition.transport.trains);
  const neededWays = needsCycleway ? ["main", "street", "footway", "cycleway"] : ["main", "street", "footway"];
  check("Map", needsCycleway ? "roads, footways, cycleways and squares" : "roads, footways and squares",
    neededWays.every((kind) => kinds.has(kind as never)) && map.cover.some((cover) => cover.kind === "square"), [...kinds].join(", "));
  check("Map", "water and land cover", map.water.length > 0 && map.cover.length > 0 && map.trees.length > 0,
    map.water.length + " water, " + map.cover.length + " cover, " + map.trees.length + " trees");
  const register = city.definition.map.treeRegister;
  if (register) {
    const kinds = map.treeKinds ?? [], known = kinds.filter((kind) => kind !== "unknown").length;
    check("Map", "trees by species from the city's tree register, credited beside OpenStreetMap",
      kinds.length === map.trees.length && known * 2 > kinds.length && raw.attribution.includes(register.attribution),
      known + " of " + map.trees.length + " trees with a species");
  }
  const roofModel = city.definition.map.roofModel;
  if (roofModel) {
    const real = drawn.filter((b) => b.roofModel).length;
    check("Map", "real roofs from the city's 3D building model for most buildings, credited beside OpenStreetMap",
      real * 2 > drawn.length && files.roofs?.attribution === roofModel.attribution && map.attribution.includes(roofModel.attribution),
      real + " of " + drawn.length + " buildings with a real roof");
  }
  const needsRail = !historical && (city.definition.transport.tram || !!city.definition.transport.trains);
  if (needsRail) check("Map", "rail and tram tracks and stops", map.rails.length > 0 && map.stops.length > 0, map.rails.length + " rails, " + map.stops.length + " stops");
  else if (!historical && (city.definition.transport.bus || city.definition.transport.lines?.length))
    check("Map", "transit stops mapped", map.stops.length > 0, map.stops.length + " stops");
  // A paged city's working map holds only the districts its world needs; the pages hold the rest (pageChecks).
  const outline = map.outline, named = city.areas.filter((area) => (area.role === "district" || area.role === "neighbourhood")
    && (!isPaged(city) || insideRing(area.at, outline)));
  check("Map", "every district named and inside the map", named.length > 0 && named.every((area) => area.name && insideRing(area.at, outline)),
    named.map((area) => area.name).join(", "));
}

// The buildings drawn over one another: every house-level building (including buried same-building parts) and every
// block-level building using the actual rings the backdrop draws.
function overlaps(map: CityMap): string[] {
  const drawn = new Set(map.buildings.filter((b) => !skippedBuilding(b, new Set()) && (b.rings[0]?.length ?? 0) >= 3)), found: string[] = [];
  const solidArea = (rings: MapRings): number =>
    ringArea(rings[0] ?? []) - rings.slice(1).reduce((sum, hole) => sum + ringArea(hole), 0);
  for (const a of drawn) {
    const [l, r, n, f] = a.box;
    for (const b of map.buildingsNear((l + r) / 2, (n + f) / 2, Math.max(r - l, f - n) / 2)) {
      if (b.index <= a.index || !drawn.has(b)) continue;
      if (Math.min(a.top, b.top) <= Math.max(a.base, b.base)) continue;
      const ground = footprintOverlap(a.rings, b.rings);
      if (ground <= SLIVER) continue;
      if (a.partOf !== undefined && a.partOf === b.partOf) {
        const aInB = ground >= 0.9 * solidArea(a.rings) && a.base >= b.base - 1e-4 && a.top <= b.top + 1e-4;
        const bInA = ground >= 0.9 * solidArea(b.rings) && b.base >= a.base - 1e-4 && b.top <= a.top + 1e-4;
        if (aInB || bInA) found.push("buried part " + a.index + " and " + b.index);
        continue;
      }
      found.push(a.index + " and " + b.index);
    }
  }
  const index = new BackdropIndex(map, new Set());
  while (!index.prepare());
  const blocks = [...index.blocks.values()].flat();
  const blockList = blocks.map((b) => {
    const rings = index.blockRings.get(b.index) ?? [];
    let l = Infinity, r = -Infinity, n = Infinity, f = -Infinity;
    for (const [x, z] of rings[0] ?? []) [l, r, n, f] = [Math.min(l, x), Math.max(r, x), Math.min(n, z), Math.max(f, z)];
    return { b, rings, box: [l, r, n, f] as const };
  }).sort((x, y) => x.box[0] - y.box[0]);
  for (let i = 0; i < blockList.length; i++) {
    const a = blockList[i]!;
    for (let j = i + 1; j < blockList.length; j++) {
      const c = blockList[j]!;
      if (c.box[0] >= a.box[1]) break;
      if (c.box[2] >= a.box[3] || a.box[2] >= c.box[3]) continue;
      if (a.b.partOf !== undefined && a.b.partOf === c.b.partOf) continue;
      if (Math.min(a.b.top, c.b.top) <= Math.max(a.b.base, c.b.base)) continue;
      if (footprintOverlap(a.rings, c.rings) > SLIVER) found.push("block " + a.b.index + " and " + c.b.index);
    }
  }
  return found;
}

// The registry society laid out on the city's layout, if there is one.
function referenceSociety(city: City): Society | undefined {
  const entry = parseRegistryIndex(registry).entries.find((e) => e.kind === "society" && e.layout === "layout/" + city.definition.layout);
  return entry && validateSociety(registryDocument(entryRef(entry)));
}

function look(city: City, check: Add, human: Human): void {
  const entries = parseRegistryIndex(registry).entries, has = (ref: string): boolean => entries.some((e) => entryRef(e) === ref);
  const { skin, layout, behavior, climate } = city.definition;
  check("Look", "the city's skin, layout and behavior are in the registry", has("skin/" + skin) && has("layout/" + layout) && has("behavior/" + behavior)
    && layoutRegistry.get(layout)?.engine === "street", [skin, layout, behavior].join(", "));
  check("Look", "a climate preset for the city", !!climatePreset(climate), climate);
  human("Look", "facade materials, roof shapes and colours against reference photos");
  human("Look", "street furniture, lamps and trees in the local style");
  human("Look", "night lighting: lamps, lit windows and the signature light; water reflections dark between lights");
}

function* aroundFeature(city: City, map: CityMap, at: [number, number]): Generator<CityMap> {
  yield map;
  if (!isPaged(city)) return;
  const folder = folderOf(city.id);
  const overview = decodeOverview(JSON.parse(readFileSync(new URL("overview.json", folder), "utf8")) as CityOverviewFile);
  const [east, south] = at;
  const keys = pagesInBox(overview.grid, new Set(overview.pages.keys()), [east - 40, east + 40, south - 40, south + 40]);
  for (const key of keys) {
    const data = JSON.parse(readFileSync(new URL("pages/" + key + ".json", folder), "utf8")) as CityMapFiles;
    yield decodeCityMap(city.id, data, "kept");
  }
}

function landmarks(city: City, map: CityMap, check: Add, human: Human): void {
  for (const [area, builder] of Object.entries(city.definition.landmarks)) {
    const feature = city.areas.find((a) => a.id === area && a.role === "landmark");
    // A landmark mapped without its name is the unnamed one by its area's point, never another city's unnamed landmark.
    const from = (b: MapBuilding): number => feature ? Math.hypot(b.centre[0] - feature.at[0], b.centre[1] - feature.at[1]) : Infinity;
    let near = false;
    if (feature) for (const candidate of aroundFeature(city, map, feature.at)) {
      near = candidate.buildings.some(building => (!building.name || building.name === feature.name) &&
        from(building) < 40 && mapLandmark(candidate, building) === landmarkBuilders[builder]);
      if (near) break;
    }
    check("Landmarks", area + " resolves to its builder and its mapped building", !!landmarkBuilders[builder] && !!near,
      builder + (feature ? " on " + feature.name : ", no area"));
  }
  if (city.definition.era !== "ancient" && city.definition.transport.trains) {
    const hasStation = map.buildings.some(grandStation)
      || (map.buildings.some((b) => b.use === "station" && !b.hidden) && map.stops.some((s) => s.kind === "station"));
    check("Landmarks", "a main station with platforms", hasStation && map.cover.some((cover) => cover.kind === "platform"));
  }
  human("Landmarks", "each landmark outside and inside at real dimensions against freely licensed references");
}

function interiors(city: City, map: CityMap, check: Add, human: Human): void {
  const homes = map.buildings.filter((b) => b.use === "house" && !b.outline && !b.hidden), counts = new Map<string, number>();
  for (const b of homes) {
    const typology = typologyOf(city, b);
    if (typology) counts.set(typology.id, (counts.get(typology.id) ?? 0) + 1);
  }
  if (isPaged(city)) for (const type of city.definition.typologies) {
    if (counts.has(type.id)) continue;
    const area = city.areas.find(area => type.when.districts?.includes(area.id));
    if (!area) continue;
    for (const candidate of aroundFeature(city, map, area.at)) {
      const count = candidate.buildings.filter(building => building.use === "house" && !building.outline && !building.hidden &&
        typologyOf(city, building)?.id === type.id).length;
      if (count) { counts.set(type.id, count); break; }
    }
  }
  for (const typology of new Set(city.definition.typologies.map((t) => t.id)))
    check("Interiors", "typology " + typology + " lays homes out and the skin finishes them", (counts.get(typology) ?? 0) > 0 && !!homeFinish(typology),
      (counts.get(typology) ?? 0) + " buildings");
  human("Interiors", "furniture inside rooms, aligned to walls and in scale; residents in sensible rooms");
}

function transport(city: City, map: CityMap, project: Society | undefined, check: Add, human: Human): void {
  const { transport: config } = city.definition;
  const rails = (kind: string) => lineIndex(map.rails.filter((rail) => rail.kind === kind).map((rail) => rail.points));
  const onTrack = (kind: string, points: readonly (readonly [number, number])[], reach: number): number =>
    points.filter((p) => !rails(kind).near([p[0], p[1]], reach)).length;
  if (config.tram && project) {
    const { sites } = cityMapLayout(project), line = tramLine(map, [...sites.values()], new WayIndex(simplifiedWays(map), () => true), []);
    const nodes = [...line?.track.nodes.values() ?? []].map((node) => [node.at[0], node.at[2]] as const);
    check("Transport", "the tram line runs on the mapped tram tracks", !!line && nodes.length > 1 && onTrack("tram", nodes, 1) === 0,
      nodes.length + " track points, " + (line?.stops.length ?? 0) + " stops");
  }
  if (config.trains) {
    const trains = passingTrains(map), points = trains.flatMap((train) =>
      [...Array(41).keys()].map((k) => { const at = train.path.at(k / 40).at; return [at[0], at[2]] as const; }));
    check("Transport", "trains run through the main station on the mapped rails", trains.length === config.trains.count && onTrack("rail", points, 1.5) === 0,
      trains.length + " trains");
    const skin = parseRegistryIndex(registry).entries.find((e) => e.kind === "skin" && e.slug === city.definition.skin);
    const sets = skin?.kind === "skin" ? skin.transport.train?.trains : undefined;
    const services = new Set(config.trains.rotations.flat());
    check("Transport", "every train service has a liveried set in the skin", [...services].every((service) => !!sets?.[service]?.length),
      [...services].join(", "));
  }
  if (project && (config.tram || config.bus || config.lines?.length)) {
    const scene = cityMapScene(project, true, false);
    const audit = auditSceneStops(map, scene);
    // Ferry piers are mapped quays with no street shelters to audit.
    const ferryOnly = !!config.lines?.length && config.lines.every((line) => line.mode === "ferry");
    const sample = audit.violations.slice(0, 3).map((v) => `${v.id}(${v.reasons.join(",") || "reach"})`).join("; ");
    check("Transport", "transit stops sit clear of roads, rails, crossings and buildings",
      (audit.total > 0 || ferryOnly) && audit.violations.length === 0,
      audit.violations.length ? `${audit.violations.length}/${audit.total} violations: ${sample}` : `${audit.total} stops, 0 violations`);
  }
  const skin = parseRegistryIndex(registry).entries.find((e) => e.kind === "skin" && e.slug === city.definition.skin);
  const dressed = skin?.kind === "skin" ? skin.transport : {};
  check("Transport", "the skin names its trams and buses", (!config.tram || !!dressed.tram) && (!config.bus || !!dressed.bus));
  const fronts = nightWindowFronts(map).size;
  check("Look", "the signature night windows front their streets", city.definition.night.windows.length === 0 || fronts > 0, fronts + " buildings");
  human("Transport", "vehicles in their real liveries and dimensions against photos; trains read clearly in the station");
}
