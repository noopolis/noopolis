// Backdrop buildings: walls extruded from footprint edges, party walls cut down to what shows above neighbours,
// flat roofs and gables. Walls use the facade shader; landmarks draw as their own models.
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { cabinFloor, houseboatPrism } from "../layout/city-canal-level.ts";
import { redRoomEdge } from "../layout/city-map-night-windows.ts";
import type { CityMap, MapBuilding } from "../layout/city-map-data.ts";
import { cityRailElevation } from "../layout/city-transit-elevation.ts";
import { drawLandmark, drawsLandmark, landmarkOwner } from "./city-backdrop-landmarks.ts";
import { ringArea, type Point2 } from "../../../shared/layout/index.ts";
import { PartyWalls } from "./city-backdrop-party.ts";
import { blankWall, facadeStyle, facadeWall, type FacadeWall } from "./city-backdrop-facades.ts";
import { hashOf, rgb, triangulate, wallLight, type BackdropSink, type FacadeSink, type Rgb } from "./city-backdrop-sink.ts";
import { cityPalette } from "./city-palettes.ts";
import { drawNeonSigns } from "./city-backdrop-neon.ts";
import { screenWalls } from "./city-backdrop-screens.ts";
import type { ScreenFront } from "../layout/city-map-screens.ts";
import { cityStreetscape } from "../layout/city-streetscape.ts";
import { drawPlatformRoof, resolveDataDrivenRoof, type PlatformRoof } from "./city-backdrop-roofs.ts";
import { drawZakkyoBuildingDetails, modernFacadeStyle, zakkyoPitchedRoof, type ExposedEdge } from "./city-backdrop-zakkyo.ts";
import { drawClassicalBuildingDetails, drawClassicalMonument, isClassicalMonument } from "./city-backdrop-ancient.ts";
import { drawPortenoBuildingDetails, hasPortenoDressing } from "./city-backdrop-porteno.ts";
import { drawBuildingPlinth } from "./city-backdrop-terrain.ts";
import { layRedRooms } from "./red-room-boxes.ts";
import { drawHull } from "./city-houseboat-hull.ts";
import { FacadeStyle, type FacadeStyleId, type TileSpan } from "../../../shared/three/index.ts";

// A roof ridge: the long axis (ux, uz), the ridge's place vc along the short axis, the half width, eave and rise.
interface Gable { ux: number; uz: number; vc: number; half: number; eave: number; rise: number }
// A pyramid roof (a spire or a turret): its apex over (x, z), its eave and rise.
interface Spire { x: number; z: number; eave: number; rise: number }
export interface Shell {
  building: MapBuilding; floor: number; top: number; capped?: boolean; gable?: Gable; spire?: Spire; platform?: PlatformRoof; wall: Rgb; roof: Rgb; band: number;
  style: FacadeStyleId; seed: number; area: number;
  // The mapped building whose parts overlap this one, or -1.
  group: number;
}
// The building a part takes its looks from (its outline), if any.
export type OutlineOf = (part: MapBuilding) => MapBuilding | undefined;

const palette = (...hexes: string[]): Rgb[] => hexes.map(rgb);
const BRICKS = palette("#5e2622", "#7a3529", "#4b2d28", "#2a2726", "#6b3a2c", "#843f30", "#3a2c28", "#5a3226", "#4a3530");
const PLASTER = palette("#ddd3bf", "#cfc3aa", "#e6dfd0", "#c9bca2"), STONE = palette("#b3a891", "#a39780");
const CHURCH = palette("#4a3f37", "#3b342f", "#57493e"), WORKS = palette("#5c5450", "#6b5c52", "#4f4a47");
const BOATS = palette("#2c4a3c", "#24384c", "#1f332c", "#3b4c5e", "#4b2a28");
const STATION = palette("#86463a"), RUIN = palette("#6e6862");
const SLATES = palette("#363a40", "#4a3833", "#2f353b", "#7a3b2e", "#5a3a30");
const FLATS = palette("#4a4744", "#55514c", "#3f3d3b"), BOAT_ROOF = palette("#2b2f30", "#3a3330");
const FLORENCE_INTONACO = palette("#e1ceae", "#d4be92", "#c8a45c", "#b88f6a", "#c9b99c", "#d9c6a3", "#c4a87d", "#b59d7a");
const FLORENCE_STONE = palette("#bf8e5f", "#a87e55", "#967251", "#85674c"), FLORENCE_CHURCH = palette("#cfc9b8", "#c2bca9", "#b5ae9a");
const FLORENCE_STATION = palette("#c49664"), FLORENCE_WORKS = palette("#9a8b78", "#8d7e6c", "#a69885");
const FLORENCE_TERRACOTTA = palette("#a06e3d", "#935e40", "#885a43", "#7d5544", "#9a6640"), FLORENCE_ROOF_FLAT = palette("#8c5e42", "#966545", "#82563e");
const PARIS_STONE = palette("#cfc3a5", "#dac8b4", "#c8beaa", "#d4c5ab", "#a69684"), PARIS_PLASTER = palette("#c8beaa", "#cfc3a5", "#d4c5ab", "#bdb39f");
const PARIS_BRICKS = palette("#b56b4e", "#a45d42", "#c18e5f", "#9c563b");
const PARIS_CHURCH = palette("#cfc3a5", "#dac8b4", "#a69684"), PARIS_STATION = palette("#cfc3a5", "#d4c5ab");
const PARIS_WORKS = palette("#a69684", "#8f877b", "#7d8794"), PARIS_BOATS = palette("#203a32", "#4a2528", "#262b30", "#24384c", "#1f332c");
const PARIS_SLATES = palette("#4c5259", "#4b5159", "#5d6878", "#4f7d73"), PARIS_ZINC = palette("#7d8794", "#5d6878", "#6e747c", "#4c5259");
const BERLIN_ALTBAU = palette("#e3d8c3", "#d4bf96", "#c69e74", "#d9c6b0", "#b87a68", "#c2c7b8", "#e8e3d8");
const BERLIN_PLATTEN = palette("#d2d0c8", "#c2c2bc", "#b6b8b5", "#cac6bc"), BERLIN_STONE = palette("#cfc7b4", "#beb5a0", "#d8d1c0", "#b3aa96");
const BERLIN_CHURCH = palette("#8e4c3b", "#9e5c46", "#c7beaa"), BERLIN_WORKS = palette("#8a857e", "#76726c", "#9c968c"), BERLIN_STATION = palette("#8a959c");
// The ground storey's height in units and how dark a wall's foot is; gables only on houses under GABLE_AREA square units.
const STOREY = 1.25, FOOT_SHADE = 0.72, GABLE_AREA = 140;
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
    return seed % 3 === 0 ? pick(BERLIN_PLATTEN, seed >>> 2) : pick(BERLIN_ALTBAU, seed >>> 3);
  }
  if (use === "houseboat") return pick(BOATS, seed);
  if (use === "church") return pick(CHURCH, seed);
  if (use === "station") return pick(STATION, seed);
  if (use === "ruin") return pick(RUIN, seed);
  if (use === "works") return pick(WORKS, seed);
  if (use === "civic") return year >= 1800 && year < 1930 ? pick(PLASTER, seed) : pick(seed % 2 ? STONE : PLASTER, seed >>> 1);
  return year >= 1820 && year < 1920 && seed % 7 === 0 ? pick(PLASTER, seed >>> 3) : pick(BRICKS, seed >>> 3);
}

// The ridge of a gabled house along the long side of its smallest enclosing rectangle.
function gableOf(outer: readonly Point2[], top: number, floor: number, steep = false, lowPitch = false): Gable | undefined {
  let best: { ux: number; uz: number; u: number; v: number; vc: number; size: number } | undefined;
  for (let i = 0; i < outer.length; i++) {
    const a = outer[i]!, b = outer[(i + 1) % outer.length]!, length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 1e-6) continue;
    const ux = (b[0] - a[0]) / length, uz = (b[1] - a[1]) / length;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, z] of outer) {
      const u = x * ux + z * uz, v = -x * uz + z * ux;
      [u0, u1, v0, v1] = [Math.min(u0, u), Math.max(u1, u), Math.min(v0, v), Math.max(v1, v)];
    }
    const size = (u1 - u0) * (v1 - v0);
    if (!best || size < best.size) best = { ux, uz, u: u1 - u0, v: v1 - v0, vc: (v0 + v1) / 2, size };
  }
  if (!best) return undefined;
  // Turn the axes so u is the long side.
  const along = best.u >= best.v;
  const ux = along ? best.ux : -best.uz, uz = along ? best.uz : best.ux;
  const half = (along ? best.v : best.u) / 2;
  let vc = best.vc;
  if (!along) {
    let low = Infinity, high = -Infinity;
    for (const [x, z] of outer) { const v = -x * uz + z * ux; [low, high] = [Math.min(low, v), Math.max(high, v)]; }
    vc = (low + high) / 2;
  }
  const rise = lowPitch
    ? Math.min(0.38 * half, 1.35, (top - floor) * 0.25)
    : steep ? Math.min(1.15 * half, (top - floor) * 0.45) : Math.min(1.15 * half, 1.8, (top - floor) * 0.4);
  return rise > 0.2 && half > 0.3 ? { ux, uz, vc, half, eave: top - rise, rise } : undefined;
}

// A spire over a part's footprint: the apex over the middle of its corners, as steep as a tower's.
function spireOf(outer: readonly Point2[], top: number, floor: number, size: number): Spire | undefined {
  let x = 0, z = 0;
  for (const p of outer) [x, z] = [x + p[0] / outer.length, z + p[1] / outer.length];
  const rise = Math.min((top - floor) * 0.45, 6 * Math.sqrt(size / Math.PI));
  return rise > 0.2 ? { x, z, eave: top - rise, rise } : undefined;
}

// A building's shell; a part (`outline` given) wears its outline's colours and windows and its own mapped roof.
export function shellOf(building: MapBuilding, outline: MapBuilding = building, city = "amsterdam", maxTop?: number): Shell {
  const seed = hashOf(outline.index), boat = building.use === "houseboat", part = outline !== building;
  const floor = boat ? cabinFloor(city) : GROUND_Y + building.base, capped = maxTop !== undefined && !boat && building.top > maxTop;
  const top = boat ? houseboatPrism(building, city)[1] : GROUND_Y + Math.max(capped ? maxTop : building.top, building.base + 0.4);
  const outer = building.rings[0] ?? [], size = Math.abs(ringArea(outer));
  const streetscape = cityStreetscape(city), classical = streetscape?.buildingDressing === "classical-masonry";
  const lower = !boat && (building.base === 0 || (classical && !part)) && ["house", "shop", "works"].includes(outline.use);
  if (capped) return { building, floor, top, capped: true, wall: wallColor(outline, seed, city, size), style: facadeStyle(outline),
    seed, area: size, group: part ? outline.index : -1, roof: pick(FLATS, seed >>> 5), band: lower ? floor + STOREY : -Infinity };
  const driven = resolveDataDrivenRoof(city, building, outline, floor, top, size, seed);
  if (driven) {
    const spire = driven.kind === "spire" ? spireOf(outer, top, floor, size) : undefined;
    const gable = driven.kind === "gable" && building.rings.length === 1 ? gableOf(outer, top, floor, !!driven.steep) : undefined;
    return {
      building, floor, top, ...(gable && { gable }), ...(spire && { spire }), ...(driven.platform && { platform: driven.platform }),
      wall: wallColor(outline, seed, city, size), style: facadeStyle(outline), seed, area: size,
      group: part ? outline.index : -1, roof: driven.roof, band: lower ? floor + STOREY : -Infinity,
    };
  }
  const spire = part && POINTED.has(building.roof) ? spireOf(outer, top, floor, size) : undefined;
  const dressed = !!streetscape?.buildingDressing, pal = cityPalette(city);
  const florence = city === "florence", paris = city === "paris", custom = !!pal.customWallRoof;
  const ridged = part ? RIDGED.has(building.roof)
    : custom || florence ? (building.use === "house" || building.use === "shop" || building.use === "civic") && building.roof !== "flat" && size < (pal.roofPitchAreaLimit ?? 400)
    : paris ? building.use === "house" && building.roof === "gabled" && size < GABLE_AREA
    : dressed ? zakkyoPitchedRoof(city, building) && size < GABLE_AREA
    : building.use === "house" && (building.roof === "unknown" || building.roof === "gabled") && size < GABLE_AREA;
  const gable = ridged && building.rings.length === 1 ? gableOf(outer, top, floor, part, (florence || dressed || !!pal.lowPitchRoofs) && !part) : undefined;
  const style = classical && outline.use === "house" && outline.rings.length > 1 ? FacadeStyle.block
    : streetscape?.modernFacades ? modernFacadeStyle(city, outline) : facadeStyle(outline);
  return {
    building, floor, top, ...(gable && { gable }), ...(spire && { spire }), wall: wallColor(outline, seed, city, size), style,
    seed, area: size, group: part ? outline.index : -1,
    roof: boat ? pick(BOAT_ROOF, seed)
      : (dressed || custom) ? pal.roofColor(building, seed, !!(gable || spire))
        : florence ? (gable || spire ? pick(FLORENCE_TERRACOTTA, seed >>> 5) : pick(FLORENCE_ROOF_FLAT, seed >>> 5))
          : paris ? (spire || building.use === "church" || building.use === "civic" || (gable && building.roof === "gabled")
            ? pick(PARIS_SLATES, seed >>> 5) : pick(PARIS_ZINC, seed >>> 5))
            : gable || spire ? pick(SLATES, seed >>> 5) : pick(FLATS, seed >>> 5),
    band: lower ? floor + STOREY : -Infinity,
  };
}

// Height of a shell's wall top (its roof line) over a point of its footprint.
export function heightAt(shell: Shell, x: number, z: number): number {
  if (shell.platform) return shell.platform.eave;
  if (shell.spire) return shell.spire.eave;
  const g = shell.gable;
  if (!g) return shell.top;
  const v = -x * g.uz + z * g.ux;
  return g.eave + g.rise * Math.max(0, 1 - Math.abs(v - g.vc) / g.half);
}

export interface BuildingOptions {
  // Draw every wall whole, without cutting party walls (for measuring what the cut saves).
  keepPartyWalls?: boolean;
}

// Where the walls go, and the outline edges (by building index) whose ground floor glows red. `spans`, when given,
// records each drawn building's vertices by its index: roof from, roof to, walls from, walls to.
export interface WallSinks { facades: FacadeSink; red: ReadonlyMap<number, ReadonlySet<number>>; screens?: ReadonlyMap<number, ScreenFront>; spans?: Map<number, TileSpan> }

/** Draws `owned`, cutting party walls against them and the `around` buildings next to them (drawn elsewhere). A great
 *  landmark of the `map` draws as its own model in the tile of its first part. */
export function drawBuildings(sink: BackdropSink, walled: WallSinks, owned: readonly MapBuilding[], around: readonly MapBuilding[],
  outlineOf: OutlineOf, options: BuildingOptions = {}, map?: CityMap): void {
  const city = map?.city ?? "amsterdam", dressing = cityStreetscape(city)?.buildingDressing, classical = dressing === "classical-masonry", porteno = hasPortenoDressing(city);
  const elev = map ? cityRailElevation(map) : undefined;
  const shell = (b: MapBuilding): Shell => shellOf(b, outlineOf(b), city, elev?.buildingCap(b.index));
  const recordFlat = (index: number, fn: () => void): void => {
    const flats = sink.floats / 6, facades = walled.facades.floats / 10;
    fn();
    walled.spans?.set(index, [flats, sink.floats / 6, facades, facades]);
  };
  const plain = owned.filter((b) => {
    const whole = map && landmarkOwner(map, b, outlineOf(b));
    if (whole && map) { if (drawsLandmark(b, whole)) recordFlat(b.index, () => drawLandmark(sink, map, whole)); return false; }
    if (classical && map && isClassicalMonument(b)) { recordFlat(b.index, () => drawClassicalMonument(sink, map, b)); return false; }
    return true;
  });
  const drawn = plain.filter((b) => (b.rings[0]?.length ?? 0) >= 3).map(shell);
  const party = new PartyWalls<Shell>();
  if (!options.keepPartyWalls) {
    const mine = new Set(plain);
    for (const s of [...drawn, ...around.filter((b) => !mine.has(b) && (b.rings[0]?.length ?? 0) >= 3).map(shell)])
      party.add(s, s.building.rings, s.group);
  }
  const signatureRed = cityPalette(map?.city).signatureRedWindows;
  for (const s of drawn) {
    const flats = sink.floats / 6, facades = walled.facades.floats / 10;
    const exposed = dressing === "zakkyo" || porteno ? [] as ExposedEdge[] : undefined;
    const covered = walls(walled, s, party, signatureRed, exposed, screenWalls(sink, walled.screens?.get(s.building.index), s));
    if (signatureRed) layRedRooms(sink, s.building, walled.red.get(s.building.index));
    if (map?.hasTerrain) drawBuildingPlinth(walled.facades, s.building.rings, s.floor, s.seed, map);
    else if (s.building.use === "houseboat") drawHull(sink, s.building.rings[0]!, s.seed, city);
    roof(sink, s, covered);
    if (classical) drawClassicalBuildingDetails(sink, s);
    else if (exposed) (porteno ? drawPortenoBuildingDetails : drawZakkyoBuildingDetails)(sink, walled.facades, city, s, exposed, walled.red.get(s.building.index));
    walled.spans?.set(s.building.index, [flats, sink.floats / 6, facades, walled.facades.floats / 10]);
  }
}

const hex = (color: Rgb): string => "#" + color.map((c) => Math.round(c * 255).toString(16).padStart(2, "0")).join("");

/** The colours the backdrop gives a building's walls and roof, as hex. */
export function shellPaint(building: MapBuilding, city = "amsterdam"): [wall: string, roof: string] {
  const { wall, roof } = shellOf(building, building, city);
  return [hex(wall), hex(roof)];
}

function walls({ facades: sink, red }: WallSinks, shell: Shell, party: PartyWalls<Shell>, signatureRed: boolean,
  exposedEdges?: ExposedEdge[], screen?: (a: Point2, b: Point2, edge: number) => void): Uint8Array | undefined {
  const light = 0.96 + (hashOf(shell.building.index + 1) % 9) / 100;
  const fronts = red.get(shell.building.index), room = redRoomEdge(shell.building.rings[0] ?? [], fronts);
  const reds = signatureRed && room !== undefined ? new Set([room]) : undefined;
  const tallest = (neighbour: Shell, at: Point2): number => heightAt(neighbour, at[0], at[1]);
  const platformEave = shell.platform ? shell.platform.eave - 0.15 : undefined;
  const coveredOuter = platformEave !== undefined ? new Uint8Array(shell.building.rings[0]?.length ?? 0) : undefined;
  shell.building.rings.forEach((ring, ri) => {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
      const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
      if (length < 1e-6) continue;
      const shade = light * wallLight(dz / length, -dx / length);
      const open = facadeWall(shell.style, shell.seed, length, shell.area, shade, ri === 0 && !!reds?.has(i));
      const blank = blankWall(shell.seed, shade);
      const at = (wall: FacadeWall): Face => ({ a, wall, shade });
      let exposed = false, covered = 0;
      for (const { from, to, neighbour, twin } of party.stretches(shell, a, b, tallest, shell.group)) {
        const peer = coveredOuter && ri === 0 ? twin ?? neighbour : undefined;
        if (peer && tallest(peer, [a[0] + dx * (from + to) / 2, a[1] + dz * (from + to) / 2]) >= platformEave!) covered += to - from;
        const points = splitAtRidge(shell, [a[0] + dx * from, a[1] + dz * from], [a[0] + dx * to, a[1] + dz * to]);
        for (let j = 0; j + 1 < points.length; j++) {
          const p = points[j]!, r = points[j + 1]!;
          const hp = heightAt(shell, p[0], p[1]), hr = heightAt(shell, r[0], r[1]);
          if (twin && covers(twin, shell, p, r)) {
            // Only what shows above the twin, and under its raised floor.
            const tp = Math.max(shell.floor, heightAt(twin, p[0], p[1])), tr = Math.max(shell.floor, heightAt(twin, r[0], r[1]));
            if (twin.floor > shell.floor)
              piece(sink, shell, at(open), p, r, shell.floor, shell.floor, Math.min(hp, twin.floor), Math.min(hr, twin.floor));
            if (hp > tp + 1e-3 || hr > tr + 1e-3) piece(sink, shell, at(open), p, r, Math.min(tp, hp), Math.min(tr, hr), hp, hr);
            continue;
          }
          if (!neighbour) {
            exposed = true;
            piece(sink, shell, at(open), p, r, shell.floor, shell.floor, hp, hr);
            continue;
          }
          // What the neighbour does not cover: under its raised floor, and above its roof line.
          if (neighbour.floor > shell.floor)
            piece(sink, shell, at(open), p, r, shell.floor, shell.floor, Math.min(hp, neighbour.floor), Math.min(hr, neighbour.floor));
          const np = Math.max(shell.floor, heightAt(neighbour, p[0], p[1])), nr = Math.max(shell.floor, heightAt(neighbour, r[0], r[1]));
          if (hp > np + 1e-3 || hr > nr + 1e-3) piece(sink, shell, at(blank), p, r, np, nr, Math.max(hp, np), Math.max(hr, nr));
        }
      }
      if (coveredOuter && ri === 0 && covered >= 0.5) coveredOuter[i] = 1;
      if (exposed && ri === 0) {
        screen?.(a, b, i);
        if (exposedEdges) exposedEdges.push({ index: i, a, b, length });
        else if (!signatureRed && fronts?.has(i)) drawNeonSigns(sink, a, b, shell.floor, shell.top, shell.building.index * 31 + i);
      }
    }
  });
  return coveredOuter;
}

// Whether a twin part's wall stands over this one's between p and r: it is taller there, or as tall and drawn first.
function covers(twin: Shell, shell: Shell, p: Point2, r: Point2): boolean {
  const mx = (p[0] + r[0]) / 2, mz = (p[1] + r[1]) / 2, mine = heightAt(shell, mx, mz), theirs = heightAt(twin, mx, mz);
  return theirs > mine + 1e-3 || (theirs > mine - 1e-3 && twin.building.index < shell.building.index);
}

// The footprint edge a wall piece lies on (from its corner `a`), its window layout and its light.
interface Face { a: Point2; wall: FacadeWall; shade: number }

// An edge, split where it crosses the ridge so the wall top follows the gable's peak.
export function splitAtRidge(shell: Shell, a: Point2, b: Point2): Point2[] {
  const g = shell.gable;
  if (!g) return [a, b];
  const sa = -a[0] * g.uz + a[1] * g.ux - g.vc, sb = -b[0] * g.uz + b[1] * g.ux - g.vc;
  if (sa * sb >= 0) return [a, b];
  const t = sa / (sa - sb);
  return [a, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], b];
}

// A wall quad from (lo, hi) at p to (lo, hi) at r, with its facade coordinates: along the edge in bays, height
// above the floor, and the roof line over the spot. Its foot darkens toward the ground storey, a shade that costs
// no extra vertices.
function piece(sink: FacadeSink, shell: Shell, { a, wall, shade }: Face, p: Point2, r: Point2, loP: number, loR: number, hiP: number,
  hiR: number): void {
  if (hiP - loP < 1e-4 && hiR - loR < 1e-4) return;
  const foot = (y: number): number => shade * (y < shell.band ? FOOT_SHADE : 1);
  const vertex = (q: Point2, y: number, light: number, roof: number): void =>
    sink.vertex(q[0], y, q[1], shell.wall, light, Math.hypot(q[0] - a[0], q[1] - a[1]) / wall.bay, y - shell.floor,
      roof - shell.floor, wall.code);
  const roofP = heightAt(shell, p[0], p[1]), roofR = heightAt(shell, r[0], r[1]);
  vertex(p, loP, foot(loP), roofP);
  vertex(r, loR, foot(loR), roofR);
  vertex(r, hiR, shade, roofR);
  vertex(p, loP, foot(loP), roofP);
  vertex(r, hiR, shade, roofR);
  vertex(p, hiP, shade, roofP);
}

function roof(sink: BackdropSink, shell: Shell, coveredOuter?: Uint8Array): void {
  if (shell.platform) return drawPlatformRoof(sink, shell, coveredOuter);
  const spire = shell.spire;
  if (spire) {
    const apex = [spire.x, spire.eave + spire.rise, spire.z] as const, outer = shell.building.rings[0] ?? [];
    for (let i = 0; i < outer.length; i++) {
      const a = outer[i]!, b = outer[(i + 1) % outer.length]!, dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz) || 1;
      sink.triangle([a[0], spire.eave, a[1]], [b[0], spire.eave, b[1]], apex, shell.roof, 0.92 * wallLight(dz / length, -dx / length));
    }
    return;
  }
  const g = shell.gable;
  if (!g) return void sink.polygon(shell.building.rings, shell.top, shell.roof);
  // Each footprint triangle cut along the ridge, its corners lifted onto the two slopes.
  for (const triangle of triangulate(shell.building.rings))
    for (const side of [1, -1]) {
      const part = clipSide(triangle, g, side);
      // The slope on side +1 faces along (-uz, ux).
      const light = 0.9 + side * (0.08 * g.ux - 0.06 * g.uz);
      for (let i = 1; i + 1 < part.length; i++) {
        const [a, b, c] = [part[0]!, part[i]!, part[i + 1]!];
        sink.triangle([a[0], heightAt(shell, a[0], a[1]), a[1]], [b[0], heightAt(shell, b[0], b[1]), b[1]],
          [c[0], heightAt(shell, c[0], c[1]), c[1]], shell.roof, light);
      }
    }
}

function clipSide(points: readonly Point2[], g: Gable, side: number): Point2[] {
  const out: Point2[] = [];
  const s = (p: Point2): number => side * (-p[0] * g.uz + p[1] * g.ux - g.vc);
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!, b = points[(i + 1) % points.length]!, sa = s(a), sb = s(b);
    if (sa >= 0) out.push(a);
    if ((sa >= 0) !== (sb >= 0)) {
      const t = sa / (sa - sb);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}
