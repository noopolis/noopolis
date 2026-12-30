import { CITY_UNIT } from "@noopolis/model";
import { hasHousePlot } from "../layout/pompeii-house-plan.ts";
// Backdrop buildings: walls extruded from footprint edges, party walls cut down to what shows above neighbours,
// flat roofs and gables. Walls use the facade shader; landmarks draw as their own models.
import { buildingFinishes } from "../layout/ancient-finishes.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { cabinFloor, houseboatPrism } from "../layout/city-canal-level.ts";
import { roomColumns, windowRoomsByBuilding, type WindowRoom } from "../layout/city-map-window-rooms.ts";
import { cutAtColumns, inRedColumn } from "./city-backdrop-red-bays.ts";
import type { CityMap, MapBuilding } from "../layout/city-map-data.ts";
import { cityRailElevation } from "../layout/city-transit-elevation.ts";
import { drawLandmark, drawsLandmark, landmarkOwner } from "./city-backdrop-landmarks.ts";
import { ringArea, type AncientFinish, type Point2 } from "../../../shared/layout/index.ts";
import { PartyWalls } from "./city-backdrop-party.ts";
import { blankWall, facadeStyle, facadeWall, type FacadeWall } from "./city-backdrop-facades.ts";
import { hashOf, hex, rgb, wallLight, type BackdropSink, type FacadeSink, type Rgb } from "./city-backdrop-sink.ts";
import { cityPalette } from "./city-palettes.ts";
import { drawNeonSigns } from "./city-backdrop-neon.ts";
import { screenWalls } from "./city-backdrop-screens.ts";
import type { ScreenFront } from "../layout/city-map-screens.ts";
import { cityStreetscape } from "../layout/city-streetscape.ts";
import { drawPlatformRoof, resolveDataDrivenRoof, type PlatformRoof } from "./city-backdrop-roofs.ts";
import { drawZakkyoBuildingDetails, modernFacadeStyle, zakkyoPitchedRoof, type ExposedEdge } from "./city-backdrop-zakkyo.ts";
import { drawPompeiiHouse, drawClassicalBuildingDetails, drawClassicalMonument, isClassicalMonument } from "./city-backdrop-ancient.ts";
import { drawAltbauFront, frontKind } from "./city-backdrop-altbau.ts";
import { drawPortenoBuildingDetails, hasPortenoDressing, paintedFronts } from "./city-backdrop-porteno.ts";
import { typologyOf } from "../layout/city-map-homes.ts";
import { cityById } from "../layout/city-registry.ts";
import { zincRise } from "../layout/city-roof-style.ts";
import type { FrontGrid } from "../layout/surveyed-fronts.ts";
import { seedAt } from "./city-detail-parts.ts";
import { drawRidges, gableOf, ridgesOf, spireOf, type Gable, type Spire } from "./city-backdrop-ridges.ts";
import { isOpenFront } from "./city-backdrop-open-front.ts";
import { doralDrawing } from "./doral-parts.ts";
import { wearFront } from "./city-backdrop-worn-front.ts";
import { detailedRome, drawRomanRoof } from "./rome-roofs.ts";
import { drawBuildingPlinth } from "./city-backdrop-terrain.ts";
import { layRedRooms } from "./red-room-boxes.ts";
import {
  BRICKS, PLASTER, STONE, CHURCH, WORKS, BOATS, STATION, RUIN, SLATES, FLATS, BOAT_ROOF, CHAPA, REVOQUE,
  FLORENCE_INTONACO, FLORENCE_STONE, FLORENCE_CHURCH, FLORENCE_STATION, FLORENCE_WORKS, FLORENCE_TERRACOTTA,
  FLORENCE_ROOF_FLAT, PARIS_STONE, PARIS_PLASTER, PARIS_BRICKS, PARIS_CHURCH, PARIS_STATION, PARIS_WORKS,
  PARIS_BOATS, PARIS_SLATES, PARIS_ZINC, BERLIN_ALTBAU, BERLIN_PLATTEN, BERLIN_STONE, BERLIN_CHURCH, BERLIN_WORKS, BERLIN_STATION,
} from "./city-backdrop-colors.ts";
import { finishSteps, type WorkSteps } from "../../../core/index.ts";
import { drawRealRoofInSteps } from "./city-backdrop-real-roofs.ts";
import { covers, eaveOver, heightAt, onLedge, runOf, splitAtBoth } from "./city-backdrop-roof-line.ts";
export { heightAt, splitAtRidge } from "./city-backdrop-roof-line.ts";
import { roofRange, type RoofModel } from "../layout/city-map-roof-model.ts";
import { overLow, ownedByPhoto, piece, plotOf, raisedSide, STOREY, type Face } from "./city-backdrop-wall-pieces.ts";
import { drawHull } from "./city-houseboat-hull.ts";
import { domeOf, drawDome, TOWER_STONE, type Dome } from "./city-backdrop-domes.ts";
import { laidAs, plainCovers, roofCovers, type RoofCovers } from "./city-roof-covers.ts";
import { FacadeStyle, LEDGE, type FacadeStyleId, type TileSpan } from "../../../shared/three/index.ts";
export interface Shell {
  building: MapBuilding; floor: number; top: number; capped?: boolean; gable?: Gable; spire?: Spire; dome?: Dome; platform?: PlatformRoof; wall: Rgb; roof: Rgb; band: number;
  // Its real roof (from the city's 3D building model) and what each of its planes is laid with; it then has no gable.
  model?: RoofModel; covers?: RoofCovers; wallFinish?: AncientFinish;
  // A large building's walls under a stepped real roof: each run between two steps a plot of its own, in this colour.
  plots?: (seed: number) => Rgb;
  style: FacadeStyleId; seed: number; area: number; porteno?: boolean; front?: number; grid?: FrontGrid | undefined;
  // The mapped building whose parts overlap this one, or -1.
  group: number;
}
// The building a part takes its looks from (its outline), if any.
export type OutlineOf = (part: MapBuilding) => MapBuilding | undefined;

// Gables only on houses under GABLE_AREA square units.
const GABLE_AREA = 140;
// A real roof over this much ground (square units) reads as several houses, as a hotel's or an office block's do: each
// of its roof pieces is a plot with its own brick and windows (city-backdrop-wall-pieces.ts).
const PLOT_AREA = 140;
// Mapped roof shapes a part draws as a ridge, and as a pyramid.
const RIDGED = new Set(["gabled", "hipped", "gambrel", "mansard"]), POINTED = new Set(["pyramidal", "dome", "round"]);
const pick = (colors: readonly Rgb[], seed: number): Rgb => colors[seed % colors.length]!;

/** Whether the scene draws this building itself, or nothing does (an outline its parts draw, a hidden one). */
export function skippedBuilding(building: MapBuilding, skip: ReadonlySet<number>): boolean {
  return !!building.outline || !!building.hidden || !!building.shed || skip.has(building.index) || (building.partOf !== undefined && skip.has(building.partOf));
}

function wallColor(building: MapBuilding, seed: number, city = "amsterdam", size = 0): Rgb {
  const pal = cityPalette(city);
  if (cityStreetscape(city)?.buildingDressing || pal.customWallRoof) return pal.wallColor(building, seed);
  const { use, year } = building;
  if (city === "florence") {
    if (use === "church") return pick(FLORENCE_CHURCH, seed);
    if (use === "station") return pick(FLORENCE_STATION, seed);
    if (use === "ruin") return pick(RUIN, seed);
    if (use === "works") return pick(FLORENCE_WORKS, seed);
    if (use === "civic") return pick(FLORENCE_STONE, seed >>> 1);
    const palazzoOrTower = building.rings.length > 1 || size > 55 || (size < 14 && building.top > 6);
    return palazzoOrTower && seed % 2 === 0 ? pick(FLORENCE_STONE, seed >>> 2) : pick(FLORENCE_INTONACO, seed >>> 3);
  }
  if (city === "paris") {
    if (use === "houseboat") return pick(PARIS_BOATS, seed);
    if (use === "church") return pick(PARIS_CHURCH, seed);
    if (use === "station") return pick(PARIS_STATION, seed);
    if (use === "ruin") return pick(RUIN, seed);
    if (use === "works") return pick(PARIS_WORKS, seed);
    if (use === "civic") return pick(PARIS_STONE, seed >>> 1);
    if (year >= 1600 && year < 1800 && seed % 5 === 0) return pick(PARIS_BRICKS, seed >>> 3);
    if ((year > 0 && year < 1850) || seed % 4 === 0) return pick(PARIS_PLASTER, seed >>> 3);
    return pick(PARIS_STONE, seed >>> 3);
  }
  if (city === "berlin") {
    if (use === "houseboat") return pick(BOATS, seed);
    if (use === "church") return pick(BERLIN_CHURCH, seed);
    if (use === "station") return pick(BERLIN_STATION, seed);
    if (use === "ruin") return pick(RUIN, seed);
    if (use === "works") return pick(BERLIN_WORKS, seed);
    if (use === "civic") return pick(BERLIN_STONE, seed >>> 1);
    if (year >= 1960 && year <= 1990) return pick(BERLIN_PLATTEN, seed >>> 2);
    if (year >= 1850 && year <= 1930) return pick(BERLIN_ALTBAU, seed >>> 3);
    const kind = frontKind(city, building);
    return kind === "platte" || (!kind && seed % 3 === 0) ? pick(BERLIN_PLATTEN, seed >>> 2) : pick(BERLIN_ALTBAU, seed >>> 3);
  }
  if (use === "houseboat") return pick(BOATS, seed);
  if (use === "church") return pick(CHURCH, seed);
  if (use === "station") return pick(STATION, seed);
  if (use === "ruin") return pick(RUIN, seed);
  if (use === "works") return pick(WORKS, seed);
  if (use === "civic") return year >= 1800 && year < 1930 ? pick(PLASTER, seed) : pick(seed % 2 ? STONE : PLASTER, seed >>> 1);
  return year >= 1820 && year < 1920 && seed % 7 === 0 ? pick(PLASTER, seed >>> 3) : pick(BRICKS, seed >>> 3);
}

// A building's shell; a part (`outline` given) wears its outline's colours and windows and its own mapped roof, and a
// building with a real roof wears that instead of the guessed one, in today's roof colours.
export function shellOf(building: MapBuilding, outline: MapBuilding = building, city = "amsterdam", maxTop?: number): Shell {
  // Tiles ask for a building's shell many times over (its walls, its neighbours' party walls): work it out once.
  const kept = shells.get(building);
  if (kept && kept.outline === outline && kept.city === city && kept.maxTop === maxTop) return kept.shell;
  const shell = shellFor(building, outline, city, maxTop);
  const facing = buildingFinishes(city, outline)?.parts?.facing;
  if (facing) { shell.wallFinish = facing.finish; shell.wall = rgb(facing.hex); }
  const paint = outline.paint ?? building.paint;
  if (paint) shell.wall = paint;
  wearFront(shell, outline, building);
  doralDrawing(city)?.villaFinish(shell);
  shells.set(building, { outline, city, maxTop, shell });
  return shell;
}
const shells = new WeakMap<MapBuilding, { outline: MapBuilding; city: string; maxTop: number | undefined; shell: Shell }>();

function shellFor(building: MapBuilding, outline: MapBuilding, city: string, maxTop?: number): Shell {
  const shell = guessedShell(building, outline, city, maxTop), model = building.roofModel, laid = building.cover && laidAs(building.cover);
  if (shell.capped || building.use === "houseboat") return shell;
  if (laid) shell.roof = laid.color;
  if (laid && shell.platform) shell.platform = { ...shell.platform, deck: laid.color };
  if (!model) return laid && building.roof === "dome"
    ? { ...shell, dome: domeOf(building.rings[0] ?? [], shell.top, shell.floor, building.tower), ...(building.tower && { wall: TOWER_STONE }), covers: plainCovers(laid.color, laid.color, laid.cover) } : shell;
  const real: Shell = { ...shell }, plain = city === "amsterdam";
  delete real.gable;
  delete real.spire;
  delete real.platform;
  const size = shell.area, plots = plain && !outline.front && size >= PLOT_AREA ? (seed: number): Rgb => wallColor(outline, seed, city, size) : undefined;
  return { ...real, model, ...(plots && { plots }), top: GROUND_Y + roofRange(model, building.rings)[1],
    roof: plain ? pick(SLATES, shell.seed >>> 5) : shell.roof, covers: plain ? roofCovers(building) : plainCovers(shell.roof, shell.roof, laid?.cover) };
}
function guessedShell(building: MapBuilding, outline: MapBuilding, city: string, maxTop?: number): Shell {
  const seed = hashOf(outline.index), boat = building.use === "houseboat", part = outline !== building;
  const floor = boat ? cabinFloor(city) : GROUND_Y + building.base, capped = maxTop !== undefined && !boat && building.top > maxTop;
  const top = boat ? houseboatPrism(building, city)[1] : GROUND_Y + Math.max(capped ? maxTop : building.top, building.base + 0.4);
  const outer = building.rings[0] ?? [], size = Math.abs(ringArea(outer));
  const streetscape = cityStreetscape(city), classical = streetscape?.buildingDressing === "classical-masonry";
  const classicalHouseStyle = classical && outline.use === "house" && (city === "athens" || outline.rings.length > 1)
    ? FacadeStyle.block : undefined;
  const lower = !boat && (building.base === 0 || (classical && !part)) && ["house", "shop", "works"].includes(outline.use);
  if (capped) return { building, floor, top, capped: true, wall: wallColor(outline, seed, city, size), style: facadeStyle(outline),
    seed, area: size, group: part ? outline.index : -1, roof: pick(FLATS, seed >>> 5), band: lower ? floor + STOREY : -Infinity };
  const driven = resolveDataDrivenRoof(city, building, outline, floor, top, size, seed);
  if (driven) {
    const type = streetscape?.balconies ? typologyOf(cityById(city), outline)?.id : undefined;
    const metal = type === "conventillo", ornate = type === "petit-hotel" || type === "renta-francesa";
    const frontSeed = streetscape?.balconies ? (seed & 127) + (metal ? 256 : ornate ? 128 : 0) : seed;
    const spire = driven.kind === "spire" ? spireOf(outer, top, floor, size) : undefined;
    if (spire && driven.rise !== undefined && driven.rise > 0.2 && driven.rise < top - floor - 0.3) {
      spire.rise = driven.rise;
      spire.eave = top - driven.rise;
    }
    const gable = driven.kind === "gable" && building.rings.length === 1 ? gableOf(outer, top, floor, !!driven.steep) : undefined;
    if (gable && driven.rise !== undefined && driven.rise > 0.2 && driven.rise < top - floor - 0.3) {
      gable.rise = driven.rise;
      gable.eave = top - driven.rise;
    }
    if (metal && gable) {
      gable.rise = zincRise(top - floor);
      gable.eave = top - gable.rise;
    }
    return {
      building, floor, top, ...(gable && { gable }), ...(spire && { spire }), ...(driven.platform && { platform: driven.platform }),
      wall: metal ? pick(CHAPA, seed) : ornate ? pick(REVOQUE, seed) : wallColor(outline, seed, city, size),
      style: classicalHouseStyle ?? facadeStyle(outline), seed: frontSeed, area: size, porteno: !!streetscape?.portenoPavement,
      group: part ? outline.index : building.cover && building.parts?.length ? building.index : -1, roof: driven.roof, band: lower ? floor + STOREY : -Infinity,
    };
  }
  const spire = part && POINTED.has(building.roof) ? spireOf(outer, top, floor, size) : undefined;
  const dressed = !!streetscape?.buildingDressing, pal = cityPalette(city);
  const florence = city === "florence", paris = city === "paris", custom = !!pal.customWallRoof;
  const ridged = part ? RIDGED.has(building.roof)
    : custom || florence ? (building.use === "house" || building.use === "shop" || building.use === "civic") && building.roof !== "flat" && size < (pal.roofPitchAreaLimit ?? 400)
    : paris ? building.use === "house" && building.roof === "gabled" && size < GABLE_AREA
    : dressed ? zakkyoPitchedRoof(city, building) && size < GABLE_AREA
    : (building.use === "house" || (city === "amsterdam" && building.use === "shop")) && (building.roof === "unknown" || building.roof === "gabled") && size < GABLE_AREA;
  const gable = !ridged || building.rings.length !== 1 ? undefined
    : gableOf(outer, top, floor, part, (florence || dressed || !!pal.lowPitchRoofs) && !part);
  // Amsterdam's deeper blocks with no mapped roof shape: a row of ridges, not a flat slab.
  const rows = city === "amsterdam" && !part && !gable && !boat && building.roof === "unknown" && size >= GABLE_AREA &&
    building.rings.length === 1 && ["house", "shop", "civic"].includes(building.use) ? ridgesOf(outer, top, floor) : undefined;
  const style = classicalHouseStyle
    ?? (streetscape?.modernFacades ? modernFacadeStyle(city, outline) : facadeStyle(outline));
  return {
    building, floor, top, ...(gable ? { gable } : rows && { gable: rows }), ...(spire && { spire }), wall: wallColor(outline, seed, city, size), style,
    seed, area: size, group: part ? outline.index : building.cover && building.parts?.length ? building.index : -1,
    roof: boat ? pick(BOAT_ROOF, seed)
      : (dressed || custom) ? pal.roofColor(building, seed, !!(gable || spire))
        : florence ? (gable || spire ? pick(FLORENCE_TERRACOTTA, seed >>> 5) : pick(FLORENCE_ROOF_FLAT, seed >>> 5))
          : paris ? (spire || building.use === "church" || building.use === "civic" || (gable && building.roof === "gabled")
            ? pick(PARIS_SLATES, seed >>> 5) : pick(PARIS_ZINC, seed >>> 5))
            : gable || spire || rows ? pick(SLATES, seed >>> 5) : pick(FLATS, seed >>> 5),
    band: lower ? floor + STOREY : -Infinity,
  };
}

export interface BuildingOptions {
  // Draw every wall whole, without cutting party walls (for measuring what the cut saves).
  keepPartyWalls?: boolean;
  // The outer ring's edges a photo covers, by building: they and the short cheeks beside them stay open.
  photoEdges?: ReadonlyMap<number, ReadonlySet<number>>;
  // The rings a building shows its neighbours, when they are not its own.
  ringsBeside?: (building: MapBuilding) => MapBuilding["rings"];
  // Drawn after each building, as a part of it, in small steps.
  finish?: (sink: BackdropSink, shell: Shell) => WorkSteps<void>;
}

// Where the walls go, and the outline edges (by building index) whose ground floor glows red. `spans`, when given,
// records each drawn building's vertices by its index: roof from, roof to, walls from, walls to.
export interface WallSinks { facades: FacadeSink; red: ReadonlyMap<number, ReadonlySet<number>>; screens?: ReadonlyMap<number, ScreenFront>; spans?: Map<number, TileSpan> }

/** Draws `owned`, cutting party walls against them and the `around` buildings next to them (drawn elsewhere). A great
 *  landmark of the `map` draws as its own model in the tile of its first part. */
export const drawBuildings = (...args: Parameters<typeof drawBuildingsInSteps>): void => finishSteps(drawBuildingsInSteps(...args));

// The same, a few buildings a step: a house tile of real roofs takes longer than a frame has.
export function* drawBuildingsInSteps(sink: BackdropSink, walled: WallSinks, owned: readonly MapBuilding[], around: readonly MapBuilding[],
  outlineOf: OutlineOf, options: BuildingOptions = {}, map?: CityMap): WorkSteps<void> {
  const city = map?.city ?? "amsterdam", dressing = cityStreetscape(city)?.buildingDressing, classical = dressing === "classical-masonry", porteno = hasPortenoDressing(city);
  const altbau = !!cityStreetscape(city)?.altbauFronts;
  const recordFlat = (index: number, fn: () => void): void => {
    const flats = sink.floats / 6, facades = walled.facades.floats / 10;
    fn(); walled.spans?.set(index, [flats, sink.floats / 6, facades, facades]);
  };
  const plain: MapBuilding[] = [];
  for (let i = 0, special = 0; i < owned.length; i++) {
    const b = owned[i]!, whole = map && landmarkOwner(map, b, outlineOf(b));
    if (whole && map) { if (drawsLandmark(b, whole)) { recordFlat(b.index, () => drawLandmark(sink, map, whole)); if (++special % 2 === 0) yield; } continue; }
    if (city === "pompeii" && hasHousePlot(b)) { recordFlat(b.index, () => drawPompeiiHouse(sink, b, false)); yield; continue; }
    if (classical && map && isClassicalMonument(b)) { recordFlat(b.index, () => drawClassicalMonument(sink, map, b)); if (++special % 2 === 0) yield; continue; }
    plain.push(b);
  }
  const { drawn, party } = yield* dressedShellsInSteps(plain, around, outlineOf, map, options);
  const signatureRed = cityPalette(map?.city).signatureRedWindows, rooms = signatureRed && map ? windowRoomsByBuilding(map) : undefined;
  let work = 0;
  for (const s of drawn) {
    if (work >= STEP_BUILDINGS) { work = 0; yield; }
    work += 1 + (s.model?.pieces.length ?? 0) / PIECES_A_HOUSE;
    const flats = sink.floats / 6, facades = walled.facades.floats / 10;
    const exposed = dressing === "zakkyo" || (porteno && !cityStreetscape(city)?.portenoPavement) || altbau ? [] as ExposedEdge[] : undefined;
    const mine = rooms?.get(s.building.index);
    const covered = yield* walls(walled, s, party, signatureRed || classical, mine, exposed, screenWalls(sink, walled.screens?.get(s.building.index), s), options.photoEdges?.get(s.building.index));
    if (mine) layRedRooms(sink, mine);
    if (map?.hasTerrain) drawBuildingPlinth(walled.facades, s.building.rings, s.floor, s.seed, map);
    else if (s.building.use === "houseboat") drawHull(sink, s.building.rings[0]!, s.seed, city);
    yield* roof(sink, walled.facades, s, covered);
    if (classical) drawClassicalBuildingDetails(sink, s, city);
    else if (exposed && altbau) drawAltbauFront(sink, city, s, exposed, (e) => eaveOver(s, e), walled.facades);
    else if (exposed) (porteno ? drawPortenoBuildingDetails : drawZakkyoBuildingDetails)(sink, walled.facades, city, s, exposed, walled.red.get(s.building.index));
    if (options.finish) yield* options.finish(sink, s);
    walled.spans?.set(s.building.index, [flats, sink.floats / 6, facades, walled.facades.floats / 10]);
  }
}

// A step draws about STEP_BUILDINGS houses' worth: a real roof of many pieces (a hotel's) counts as one house more for
// every PIECES_A_HOUSE of them.
const STEP_BUILDINGS = 24, PIECES_A_HOUSE = 4, STEP_RUNS = 32;

/** The shells of `plain` as the backdrop dresses them, and the party walls they share with each other and `around`. */
export const dressedShells = (...args: Parameters<typeof dressedShellsInSteps>): { drawn: Shell[]; party: PartyWalls<Shell> } =>
  finishSteps(dressedShellsInSteps(...args));

function* dressedShellsInSteps(plain: readonly MapBuilding[], around: readonly MapBuilding[], outlineOf: OutlineOf, map?: CityMap,
  { keepPartyWalls = false, ringsBeside }: BuildingOptions = {}): WorkSteps<{ drawn: Shell[]; party: PartyWalls<Shell> }> {
  const city = map?.city ?? "amsterdam", elev = map ? cityRailElevation(map) : undefined;
  const shell = (b: MapBuilding): Shell => shellOf(b, outlineOf(b), city, elev?.buildingCap(b.index));
  const drawn = plain.filter((b) => (b.rings[0]?.length ?? 0) >= 3).map(shell);
  const painted = map && hasPortenoDressing(city) && paintedFronts(map);
  if (painted) for (const front of drawn.filter((f) => painted.has(f.building.index)))
    [front.wall, front.seed] = [pick(CHAPA, seedAt(...front.building.centre)), (front.seed & 127) + 384];
  const party = new PartyWalls<Shell>(), mine = new Set(plain);
  let added = 0;
  if (!keepPartyWalls) for (const s of [...drawn, ...around.filter((b) => !mine.has(b) && (b.rings[0]?.length ?? 0) >= 3).map(shell)]) {
    party.add(s, ringsBeside?.(s.building) ?? s.building.rings, s.group);
    if (++added % STEP_BUILDINGS === 0) yield;
  }
  return { drawn, party };
}

/** The colours the backdrop gives a building's walls and roof, as hex. */
export function shellPaint(building: MapBuilding, city = "amsterdam"): [wall: string, roof: string] {
  const { wall, roof } = shellOf(building, building, city);
  return [hex(wall), hex(roof)];
}

// Under a real roof a step reads about STEP_RUNS runs of wall against it.
function* walls({ facades: sink, red }: WallSinks, shell: Shell, party: PartyWalls<Shell>, omitNeon: boolean,
  rooms: readonly WindowRoom[] | undefined, exposedEdges?: ExposedEdge[], screen?: (a: Point2, b: Point2, edge: number) => void,
  skipEdges?: ReadonlySet<number>): WorkSteps<Uint8Array | undefined> {
  const light = 0.96 + (hashOf(shell.building.index + 1) % 9) / 100;
  const fronts = red.get(shell.building.index), reds = roomColumns(rooms);
  const tallest = (neighbour: Shell, at: Point2): number => heightAt(neighbour, at[0], at[1]);
  const platformEave = shell.platform ? shell.platform.eave - 0.15 : undefined;
  const coveredOuter = platformEave !== undefined ? new Uint8Array(shell.building.rings[0]?.length ?? 0) : undefined;
  let runs = 0;
  for (const [ri, ring] of shell.building.rings.entries()) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
      const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
      if (length < 1e-6) continue;
      if (ri === 0 && ownedByPhoto(skipEdges, i, ring.length, length * CITY_UNIT < 1.6)) continue;
      const shade = light * wallLight(dz / length, -dx / length);
      const style = fronts?.has(i) && shell.style <= 3 && shell.style > 0 && shell.porteno ? 2 : shell.style;
      const open = facadeWall(style, shell.seed, length, shell.area, shade, !!shell.front, shell.grid?.bay), columns = ri === 0 ? reds?.get(i) : undefined;
      const door = columns && facadeWall(style, shell.seed, length, shell.area, shade, true);
      const blank = blankWall(shell.seed, shade, !!shell.front);
      const at = (wall: FacadeWall, roof?: readonly [number, number], color = shell.wall): Face => roof ? { a, wall, shade, roof, color } : { a, wall, shade, color };
      let exposed = false, covered = 0;
      for (const { from, to, neighbour, twin } of party.stretches(shell, a, b, tallest, shell.group)) {
        const peer = coveredOuter && ri === 0 ? twin ?? neighbour : undefined;
        if (peer && tallest(peer, [a[0] + dx * (from + to) / 2, a[1] + dz * (from + to) / 2]) >= platformEave!) covered += to - from;
        const points = cutAtColumns(splitAtBoth(shell, twin ?? neighbour, [a[0] + dx * from, a[1] + dz * from], [a[0] + dx * to, a[1] + dz * to]), a, open.bay, columns);
        runs += points.length - 1;
        for (let j = 0; j + 1 < points.length; j++) {
          const p = points[j]!, r = points[j + 1]!;
          const [hp, hr] = runOf(shell, p, r, true), run = shell.model ? [hp, hr] as const : undefined;
          const plot = plotOf(shell, p, r), color = plot === shell.seed || !shell.plots ? shell.wall : shell.plots(plot);
          const front = plot === shell.seed ? open : facadeWall(style, plot, length, shell.area, shade, !!shell.front, shell.grid?.bay);
          const face = at(door && inRedColumn(a, p, r, open.bay, columns) ? door : front, run, color);
          if (twin && covers(twin, shell, p, r)) {
            // Only what shows above the twin, and under its raised floor.
            const [tp, tr] = runOf(twin, p, r).map((h) => Math.max(shell.floor, h)) as [number, number];
            if (twin.floor > shell.floor)
              piece(sink, shell, face, p, r, shell.floor, shell.floor, Math.min(hp, twin.floor), Math.min(hr, twin.floor));
            if (hp > tp + 1e-3 || hr > tr + 1e-3) piece(sink, shell, face, p, r, tp, tr, hp, hr);
            continue;
          }
          if (!neighbour) {
            exposed = true;
            const wall = onLedge(shell, p, r, Math.max(hp, hr)) ? { ...face.wall, code: face.wall.code + LEDGE } : face.wall;
            // Under its eave an open front is built (city-backdrop-open-front.ts).
            const foot = ri === 0 && exposedEdges && isOpenFront(shell) ? eaveOver(shell, { a, b }) : shell.floor;
            piece(sink, shell, { ...face, wall }, p, r, Math.min(foot, hp), Math.min(foot, hr), hp, hr);
            continue;
          }
          // What the neighbour does not cover: under its raised floor, and above its roof line.
          if (neighbour.floor > shell.floor)
            piece(sink, shell, face, p, r, shell.floor, shell.floor, Math.min(hp, neighbour.floor), Math.min(hr, neighbour.floor));
          const [np, nr] = runOf(neighbour, p, r).map((h) => Math.max(shell.floor, h)) as [number, number];
          if (hp > np + 1e-3 || hr > nr + 1e-3) piece(sink, shell, overLow(shell, np, hp) ? face : at(blank, run, color), p, r, np, nr, hp, hr);
        }
      }
      if (shell.model && ++runs >= STEP_RUNS) { runs = 0; yield; }
      if (coveredOuter && ri === 0 && covered >= 0.5) coveredOuter[i] = 1;
      if (exposed && ri === 0) {
        screen?.(a, b, i);
        if (exposedEdges) exposedEdges.push({ index: i, a, b, length });
        else if (!omitNeon && !shell.porteno && fronts?.has(i)) drawNeonSigns(sink, a, b, shell.floor, shell.top, shell.building.index * 31 + i);
      }
    }
  }
  return coveredOuter;
}

function* roof(sink: BackdropSink, facades: FacadeSink, shell: Shell, coveredOuter?: Uint8Array): WorkSteps<void> {
  const { model, dome, spire } = shell;
  if (dome) return drawDome(sink, dome, shell.covers!.pitched);
  if (model) return yield* drawRealRoofInSteps(sink, model, shell.building.rings, shell.wall, shell.covers ?? plainCovers(shell.roof), raisedSide(facades, shell, model));
  if (shell.platform) return drawPlatformRoof(sink, shell, coveredOuter);
  if (spire) {
    const apex = [spire.x, spire.eave + spire.rise, spire.z] as const, outer = shell.building.rings[0] ?? [];
    for (let i = 0; i < outer.length; i++) {
      const a = outer[i]!, b = outer[(i + 1) % outer.length]!, dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz) || 1;
      sink.triangle([a[0], spire.eave, a[1]], [b[0], spire.eave, b[1]], apex, shell.roof, 0.92 * wallLight(dz / length, -dx / length));
    }
    return;
  }
  if (!shell.gable && detailedRome(sink.city) && drawRomanRoof(sink, shell)) return;
  if (!shell.gable) return void sink.polygon(shell.building.rings, shell.top, shell.roof);
  drawRidges(sink, shell.building.rings, shell.gable, shell.roof);
}
