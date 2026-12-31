// The street furniture of an Amsterdam detail tile at its mapped points: canal lanterns (lit after dusk), benches,
// bins, bike racks with a few bicycles, dark red-brown Amsterdammertjes, zebra crossings and traffic lights; fences,
// railings, walls and kerbs along the mapped barriers; and the low stone quay edge along every canal, with
// bollards where a street runs along it.
import { realDoral } from "./doral-look.ts";
import { citySolids, illuminated } from "../../../shared/layout/index.ts";
import { ancientFinishes } from "../layout/ancient-finishes.ts";
import type { MapFurniture } from "../layout/city-map-data.ts";
import { GROUND_Y, WALK_Y, WATER_Y, WAY_Y } from "../layout/city-map-levels.ts";
import { waterLevel } from "../layout/city-canal-level.ts";
import { amsterdamLantern } from "../layout/skin-amsterdam.ts";
import { drawBerlinGasLantern } from "../layout/skin-berlin-streetscape.ts";
import { florenceLantern } from "../layout/skin-florence.ts";
import { parisLantern } from "../layout/skin-paris.ts";
import { tokyoLampPost } from "../layout/skin-tokyo-streetscape.ts";
import { parkedFiets } from "../layout/amsterdam-fiets.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { renderLook } from "../../../core/index.ts";
import type { TileSpan } from "../../../shared/three/index.ts";
import { onWater } from "../layout/city-bridge-arches.ts";
import { drawHbfMarked, hbfReplacesFurniture } from "./berlin-hbf-platforms.ts";
import { stationQuay } from "./berlin-station-quay.ts";
import { underAmsterdamHall } from "./amsterdam-train-hall.ts";
import { exposedBank } from "./city-quay-walls.ts";
import { ribbonEdges } from "./city-backdrop-lines.ts";
import { hashOf, rgb, type BackdropSink, type GroundSink } from "./city-backdrop-sink.ts";
import { Layer } from "./city-ground-layers.ts";
import { cityPalette, type DetailPalette } from "./city-palettes.ts";
import { terrainLayerLift } from "./city-backdrop-terrain.ts";
import { appendFaces, beam, block, edgeFace, jitter, post, seedAt, spots, stripPiece } from "./city-detail-parts.ts";
import { SIDEWALK_Y, wayFrame } from "./city-detail-streets.ts";
import { crossingFrame, drawCrossing, drawSignals } from "./city-detail-crossings.ts";
import { cityStreetscape } from "../layout/city-streetscape.ts";
import { boulevardLamp } from "./city-porteno-pavement.ts";
import { classicalStreetProp } from "./ancient-props.ts";
import { underBirHakeimHall } from "./station-place-paris.ts";
import { railSpan, streetProp } from "./street-kit.ts";
import { emitAmsterdamStreetProp, postHitsAmsterdamCar, streetItemCleared } from "./city-street-props.ts";
import { streetDataEnabled } from "../layout/city-street-tiles.ts";
import { caminitoLamp } from "./city-caminito.ts";
import type { DetailIndex, Line, NearestSegment, TileItems } from "./city-detail-index.ts";

const BOLLARD = rgb("#5e211b"), BOLLARD_CAP = rgb("#6f2a22"), WOOD = rgb("#8c6a48"), IRON = rgb("#2b2f2d");
const FLORENCE_BOLLARD = rgb("#737069"), FLORENCE_BOLLARD_CAP = rgb("#8c8880");
const PARIS_BOLLARD = rgb("#2e3236"), PARIS_BOLLARD_CAP = rgb("#3c4146");
const BERLIN_BOLLARD = rgb("#3a4b46"), BERLIN_BOLLARD_CAP = rgb("#4e605a");
const BIN = rgb("#34493c"), BIN_LID = rgb("#25302a"), BERLIN_BIN = rgb("#e85d1a"), BERLIN_BIN_LID = rgb("#3a3e42"), HOOP = rgb("#a3a7a6");
const FENCE = rgb("#2b302d"), RAILING = rgb("#3e4542"), WALL = rgb("#7c4c3b"), FLORENCE_WALL = rgb("#a87e55"), PARIS_WALL = rgb("#a69684"), BERLIN_WALL = rgb("#a69c8c"), WALL_CAP = rgb("#9e988e"), KERB = rgb("#a7a39a");
const COPING = rgb("#8f8a81"), FLORENCE_COPING = rgb("#a49784"), PARIS_COPING = rgb("#a69b8a"), BERLIN_COPING = rgb("#9e998e"), QUAY_WALL = rgb("#4b3930"), FLORENCE_QUAY_WALL = rgb("#8a755c"), PARIS_QUAY_WALL = rgb("#847a69"), BERLIN_QUAY_WALL = rgb("#7a7368");
// The worn bluestone of the canal photos, for the look that has the real street.
const QUAY_STONE = rgb("#514f4c"), COPING_Y = WALK_Y + 0.004;
const LANTERN_SCALE = 0.56;

// The nearest way of a kind to a point, and its heading.
function nearestWay(index: DetailIndex, at: Point2, reach: number, drivable: boolean): (NearestSegment & { yaw: number }) | null {
  const found = drivable ? index.nearestRoad(at[0], at[1], reach) : index.nearest(at[0], at[1], reach, (items) => items.ways, index.wayLines);
  return found && { ...found, yaw: Math.atan2(found.along[1], found.along[0]) };
}

function lantern(sink: BackdropSink, [x, z]: Point2, city: string, d: DetailPalette, y = WALK_Y): void {
  if (city === "amsterdam" && emitAmsterdamStreetProp(sink, "street-lamp", x, y, z, 0)) return;
  if (streetProp(sink, "lamp", x, y, z, 0, LANTERN_SCALE)) return;
  if (classicalStreetProp(sink, "lamp", x, y, z, 0, city, d)) return;
  const solids = citySolids(), base: [number, number, number] = [x, y, z];
  const customLamp = cityPalette(city).lamp;
  if (cityStreetscape(city)?.portenoPavement) boulevardLamp(solids, base);
  else if (customLamp) customLamp(solids, base, LANTERN_SCALE);
  else if (city === "florence") florenceLantern(solids, { id: "", base, center: base, emission: base, radius: 0 }, LANTERN_SCALE, 1, 0);
  else if (city === "paris") parisLantern(solids, { id: "", base, center: base, emission: base, radius: 0 }, LANTERN_SCALE, 1, 0);
  else if (city === "berlin") drawBerlinGasLantern(solids, base, LANTERN_SCALE);
  else if (city === "tokyo") tokyoLampPost(solids, base, 0.72, 1, 0);
  else amsterdamLantern(solids, { id: "", base, center: base, emission: base, radius: 0 }, LANTERN_SCALE, 1, 0);
  appendFaces(sink, solids.faces);
}

function bollard(sink: BackdropSink, x: number, z: number, city: string, d: DetailPalette, y = WALK_Y): void {
  if (city === "amsterdam" && emitAmsterdamStreetProp(sink, "street-bollard", x, y, z, 0)) return;
  if (streetProp(sink, "bollard", x, y, z, 0, .365 / .84)) return;
  if (classicalStreetProp(sink, "bollard", x, y, z, 0, city, d)) return;
  if (d.style === "tokyo") {
    post(sink, x, y, z, 0.075, 0.33, d.bollard);
    post(sink, x, y + 0.33, z, 0.06, 0.035, d.bollardCap);
    return;
  }
  const florence = city === "florence", paris = city === "paris", berlin = city === "berlin";
  const body = florence ? FLORENCE_BOLLARD : paris ? PARIS_BOLLARD : berlin ? BERLIN_BOLLARD : BOLLARD;
  const cap = florence ? FLORENCE_BOLLARD_CAP : paris ? PARIS_BOLLARD_CAP : berlin ? BERLIN_BOLLARD_CAP : BOLLARD_CAP;
  post(sink, x, y, z, florence ? 0.09 : 0.075, florence ? 0.31 : 0.33, body);
  post(sink, x, y + (florence ? 0.31 : 0.33), z, florence ? 0.075 : 0.06, 0.035, cap);
}

function bench(sink: BackdropSink, [x, z]: Point2, yaw: number, city: string, d: DetailPalette, y = WALK_Y): void {
  if (city === "amsterdam" && emitAmsterdamStreetProp(sink, "street-bench", x, y, z, yaw)) return;
  if (streetProp(sink, "bench", x, y, z, yaw + Math.PI)) return;
  if (classicalStreetProp(sink, "bench", x, y, z, yaw, city, d)) return;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const iron = d.style === "tokyo" ? d.iron : IRON, wood = d.style === "tokyo" ? d.wood : WOOD;
  for (const u of [-0.27, 0.27]) block(sink, x + c * u, y, z + s * u, 0.04, 0.18, 0.2, iron, yaw);
  block(sink, x, y + 0.18, z, 0.75, 0.03, 0.2, wood, yaw);
  block(sink, x - s * 0.1, y + 0.24, z + c * 0.1, 0.75, 0.12, 0.025, wood, yaw);
}

function bin(sink: BackdropSink, [x, z]: Point2, yaw: number, city: string, d: DetailPalette, seed: number, y = WALK_Y): void {
  if (city === "amsterdam" && emitAmsterdamStreetProp(sink, "street-bin", x, y, z, yaw)) return;
  if (streetProp(sink, "bin", x, y, z, yaw)) return;
  if (classicalStreetProp(sink, "bin", x, y, z, yaw, city, d)) return;
  if (d.style === "tokyo") {
    // Roadside beverage vending machine (jidohanbaiki, 1.83 m x 0.95 m x 0.70 m) with glowing cool-white display.
    const solids = citySolids(), accent = seed % 2 === 0 ? "#d43c2c" : "#1d68b8";
    const c = Math.cos(yaw), s = Math.sin(yaw);
    solids.box(x, y, z, 0.4, 0.76, 0.29, "#eef1f4", yaw);
    solids.box(x, y + 0.64, z, 0.41, 0.12, 0.3, accent, yaw);
    solids.box(x - s * 0.15, y + 0.3, z + c * 0.15, 0.33, 0.29, 0.015, illuminated("#e8f6ff"), yaw);
    solids.box(x + c * 0.32, y, z + s * 0.32, 0.18, 0.34, 0.18, "#6a737b", yaw);
    appendFaces(sink, solids.faces);
    return;
  }
  const berlin = city === "berlin";
  block(sink, x, y, z, 0.2, 0.36, 0.2, berlin ? BERLIN_BIN : BIN, yaw);
  block(sink, x, y + 0.36, z, 0.22, 0.03, 0.22, berlin ? BERLIN_BIN_LID : BIN_LID, yaw);
}

const HOOP_GAP = 0.36, BIKE_HALF = 0.36, RACK_REACH = 2.2, RACK_STEP = 0.12;
const rackHoops = (seed: number): number => 3 + (seed % 3);

/**
 * Where a rack of Tokyo stands in the detailed look: on free pavement, with its hoops and bicycles clear of roads,
 * crossings, houses and other street furniture. That is its mapped place or the nearest free one within about five
 * metres on the street side; null when there is none. Elsewhere racks also stand in the parking lane.
 */
export function rackSpot(index: DetailIndex, at: Point2, yaw: number, seed: number, d: DetailPalette): Point2 | null {
  if (d.style !== "tokyo" || renderLook() !== "detailed") return at;
  const c = Math.cos(yaw), s = Math.sin(yaw), end = (rackHoops(seed) - 1) / 2 * HOOP_GAP + 0.05, reach = RACK_REACH + end + 1;
  const around = index.map.furniture.filter((item) => item.at !== at && Math.hypot(item.at[0] - at[0], item.at[1] - at[1]) < reach + 1);
  const crossings = around.flatMap((item) => item.kind === "crossing" ? crossingFrame(index, item.at, 0.85) ?? [] : []);
  const things = around.filter((item) => item.kind !== "crossing");
  const free = ([x, z]: Point2, moved: boolean): boolean => {
    if (moved && things.some(({ at: [a, b] }) => Math.abs((a - x) * c + (b - z) * s) < end + 0.3 && Math.abs((b - z) * c - (a - x) * s) < BIKE_HALF + 0.1)) return false;
    for (let u = -end; u <= end + 1e-6; u += end / 3) for (const v of [-BIKE_HALF, 0, BIKE_HALF]) {
      const px = x + c * u - s * v, pz = z + s * u + c * v;
      if (index.onCarriageway(px, pz, 0) || index.inBuilding(px, pz) || onWater(index.map, px, pz)) return false;
      if (crossings.some(({ centre: [a, b], along: [e, f], half, halfLen }) => Math.abs((px - a) * e + (pz - b) * f) <= halfLen && Math.abs((px - a) * f - (pz - b) * e) <= half)) return false;
    }
    return true;
  };
  if (free(at, false)) return at;
  const off = ([x, z]: Point2): number => { const road = index.nearestRoad(x, z, 8); return road ? road.distance - index.groundHalf(road.line, x, z) : 0; };
  const back = Math.max(1.2, off(at)), n = Math.ceil(RACK_REACH / RACK_STEP), spots: Point2[] = [];
  for (let i = -n; i <= n; i++) for (let k = -n; k <= n; k++) if (Math.hypot(i, k) * RACK_STEP <= RACK_REACH) spots.push([at[0] + (c * i - s * k) * RACK_STEP, at[1] + (s * i + c * k) * RACK_STEP]);
  const far = (p: Point2): number => Math.hypot(p[0] - at[0], p[1] - at[1]);
  return spots.sort((a, b) => far(a) - far(b)).find((p) => free(p, true) && off(p) <= back) ?? null;
}

// A row of inverted-U hoops across the street, with a few bicycles parked against them.
function bikeRack(sink: BackdropSink, [x, z]: Point2, yaw: number, seed: number, d: DetailPalette, y = WALK_Y, city = "", hasRealBikes = false): void {
  const c = Math.cos(yaw), s = Math.sin(yaw), hoops = rackHoops(seed), solids = citySolids();
  const hoop = d.style === "tokyo" ? d.hoop : HOOP;
  for (let k = 0; k < hoops; k++) {
    const u = (k - (hoops - 1) / 2) * HOOP_GAP, hx = x + c * u, hz = z + s * u;
    const foot = (v: number): [number, number] => [hx - s * v, hz + c * v];
    const [ax, az] = foot(-0.16), [bx, bz] = foot(0.16), top = y + 0.32;
    if (!(city === "amsterdam" && emitAmsterdamStreetProp(sink, "street-bike-rack", hx, y, hz, yaw))
      && !streetProp(sink, "bike-rack", hx, y, hz, yaw)) {
      beam(sink, [ax, y, az], [ax, top, az], 0.025, hoop);
      beam(sink, [bx, y, bz], [bx, top, bz], 0.025, hoop);
      beam(sink, [ax, top, az], [bx, top, bz], 0.025, hoop);
    }
    if (!hasRealBikes && (seed >>> (k + 3)) % 3 !== 0) parkedFiets(solids, hx + c * 0.1, y, hz + s * 0.1, yaw + Math.PI / 2);
  }
  appendFaces(sink, solids.faces);
}

function furniture(sink: BackdropSink, ground: GroundSink, index: DetailIndex, item: MapFurniture, d: DetailPalette): void {
  const seed = seedAt(item.at[0], item.at[1], 17), city = index.map.city;
  const dy = index.map.hasTerrain ? index.map.groundOffset(item.at[0], item.at[1]) + terrainLayerLift(Layer.sidewalk) : 0;
  switch (item.kind) {
    case "lamp":
      if (cityStreetscape(city)?.paintedStreet && caminitoLamp(sink, index, item.at)) return;
      if (postHitsAmsterdamCar(sink, index.map, item.at[0], item.at[1])) return;
      lantern(sink, item.at, city, d, WALK_Y + dy);
      return;
    case "bollard":
      if (postHitsAmsterdamCar(sink, index.map, item.at[0], item.at[1])) return;
      bollard(sink, item.at[0], item.at[1], city, d, WALK_Y + dy);
      return;
    case "crossing":
      drawCrossing(sink, ground, index, item.at, d);
      return;
    case "signals":
      drawSignals(sink, ground, index, item.at, seed, d);
      return;
    default: {
      if (streetItemCleared(index.map, item.at)) return;
      const road = nearestWay(index, item.at, 6, false), yaw = road?.yaw ?? (seed % 628) / 100;
      if (item.kind === "bench") {
        let at: Point2 = item.at;
        if (city === "florence") {
          const nearTram = index.map.stops.find((s) => s.kind === "tram" && Math.hypot(s.at[0] - at[0], s.at[1] - at[1]) < 4.5);
          if (nearTram) {
            const c = Math.cos(yaw), s = Math.sin(yaw);
            const a: Point2 = [at[0] + c * 3.2, at[1] + s * 3.2], b: Point2 = [at[0] - c * 3.2, at[1] - s * 3.2];
            const da = Math.hypot(a[0] - nearTram.at[0], a[1] - nearTram.at[1]);
            const db = Math.hypot(b[0] - nearTram.at[0], b[1] - nearTram.at[1]);
            at = da >= db ? a : b;
          }
        }
        bench(sink, at, yaw, city, d, WALK_Y + dy);
      } else if (item.kind === "bin") bin(sink, item.at, yaw, city, d, seed, WALK_Y + dy);
      else {
        const spot = rackSpot(index, item.at, yaw, seed, d);
        if (spot) bikeRack(sink, spot, yaw, seed, d, WALK_Y + dy, city, streetDataEnabled(city));
      }
    }
  }
}

function barrier(sink: BackdropSink, index: DetailIndex, n: number, segments: readonly number[], d: DetailPalette): void {
  const { kind } = index.barriers[n]!, line = index.barrierLines[n]!, city = index.map.city;
  const terrain = index.map.hasTerrain;
  const liftAt = (p: Point2): number => terrain ? index.map.groundOffset(p[0], p[1]) + terrainLayerLift(Layer.sidewalk) : 0;
  if (kind === "wall" || kind === "kerb") {
    const half = kind === "wall" ? 0.07 : 0.04, topBase = kind === "wall" ? WALK_Y + 0.55 : SIDEWALK_Y;
    const [left, right] = ribbonEdges(line.points, half);
    const themed = d.style === "tokyo" || d.style === "classical";
    const wallTone = themed ? d.wall
      : city === "florence" ? FLORENCE_WALL : city === "paris" ? PARIS_WALL : city === "berlin" ? BERLIN_WALL : WALL;
    const cap = themed ? d.wallCap : WALL_CAP, kerb = themed ? d.kerb : KERB;
    const garden = kind === "wall" ? ancientFinishes(city)?.gardenWalls : undefined, finish = garden?.[hashOf(n) % garden.length];
    for (const i of segments) {
      const a = line.points[i], b = line.points[i + 1];
      const dh = terrain && a && b ? liftAt([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]) : 0;
      // On a slope the foot goes down to the lower end, so no light shows under the wall.
      const top = topBase + dh, foot = WAY_Y + (terrain && a && b ? Math.min(dh, liftAt(a), liftAt(b)) : 0);
      stripPiece(sink, left, right, i, 0, 1, top, kind === "wall" ? cap : kerb, finish && "gardenCoping");
      for (const edge of [left, right]) edgeFace(sink, edge, i, foot, top, kind === "wall" ? jitter(wallTone, n, 0.05) : kerb, foot, top, finish);
    }
    return;
  }
  const height = kind === "fence" ? 0.5 : 0.4;
  const themedRail = d.style === "tokyo" || d.style === "classical";
  const color = kind === "fence" ? (themedRail ? d.fence : FENCE) : (themedRail ? d.railing : RAILING);
  const every = kind === "fence" ? 1 : 0.6;
  for (const i of segments) {
    const a = line.points[i]!, b = line.points[i + 1]!;
    if (underBirHakeimHall(index.map, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) continue;
    // Bridge rails already follow the deck outline. A barrier spanning open water (a lock or a
    // shipping channel) must not put a street-level railing across the road above it.
    if (kind === "railing" && waterLevel(city) < WATER_Y && onWater(index.map, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) continue;
    const da = liftAt(a), db = liftAt(b);
    if (railSpan(sink, kind, a, b, WALK_Y + da, WALK_Y + db, height)) continue;
    for (const h of kind === "fence" ? [0.15, 0.45] : [0.38]) beam(sink, [a[0], WALK_Y + da + h, a[1]], [b[0], WALK_Y + db + h, b[1]], 0.025, color);
    for (const [t] of spots(line.at, i, every)) {
      const x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
      const dAt = liftAt([x, z]);
      beam(sink, [x, WALK_Y + dAt, z], [x, WALK_Y + dAt + height, z], 0.035, color);
    }
  }
}

// The stone coping on the bank side of a canal's edge, its wall face down to the water, and bollards where configured.
function quay(sink: BackdropSink, index: DetailIndex, n: number, segments: readonly number[], d: DetailPalette): void {
  const line: Line = index.quayLines[n]!, water = index.quayWater[n]!, city = index.map.city;
  const florence = city === "florence", paris = city === "paris", berlin = city === "berlin", themed = d.style === "tokyo" || d.style === "classical";
  const coping = themed ? d.coping : florence ? FLORENCE_COPING : paris ? PARIS_COPING : berlin ? BERLIN_COPING : streetDataEnabled(city) ? QUAY_STONE : COPING;
  const quayWall = themed ? d.quayWall : florence ? FLORENCE_QUAY_WALL : paris ? PARIS_QUAY_WALL : berlin ? BERLIN_QUAY_WALL : QUAY_WALL;
  const [left, right] = ribbonEdges(line.points, 0.09, -water * 0.09), edge = water > 0 ? left : right;
  // Water sunk below the street has its brick wall drawn with the ground (city-quay-walls.ts): the face here only
  // closes the step up to this coping.
  const terrain = index.map.hasTerrain, sunken = !terrain && waterLevel(city) < WATER_Y;
  for (const i of segments) {
    const a = line.points[i], b = line.points[i + 1];
    const dh = terrain && a && b ? index.map.groundOffset((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) + terrainLayerLift(Layer.quay) : 0;
    if (sunken && a && b && !exposedBank(index.map, a, b, water)) continue;
    const topY = COPING_Y + dh;
    stripPiece(sink, left, right, i, 0, 1, topY, coping);
    edgeFace(sink, edge, i, sunken ? GROUND_Y + 0.006 : WATER_Y, topY, quayWall);
    if (berlin && stationQuay(sink, line, i, topY)) continue;
    if (!d.quayBollards) continue;
    const inset = streetDataEnabled(city) ? 0.24 : 0.4;
    for (const [t] of spots(line.at, i, 1.7)) {
      const [at, along] = wayFrame(line, i, t), x = at[0] + along[1] * water * inset, z = at[1] - along[0] * water * inset;
      if (!nearestWay(index, [x, z], 2.6, true)) continue;
      if (postHitsAmsterdamCar(sink, index.map, x, z)) continue;
      bollard(sink, x, z, city, d, topY - 0.004);
    }
  }
}

/** The furniture, barriers and quays of one tile. */
export function drawDetailFurniture(
  sink: BackdropSink, ground: GroundSink, index: DetailIndex, items: TileItems, spans?: Map<number, TileSpan>,
): void {
  const d = cityPalette(index.map.city).detail;
  for (const { line, segments } of items.quays) quay(sink, index, line, segments, d);
  // The air picture of the real Doral shows its fences and hedges.
  if (!realDoral(index.map.city)) for (const { line, segments } of items.barriers) if (!underAmsterdamHall(index.map, index.barriers[line]!.points)) barrier(sink, index, line, segments, d);
  for (const item of items.furniture)
    drawHbfMarked(spans, sink, hbfReplacesFurniture(index.map, item.at[0], item.at[1]), () => furniture(sink, ground, index, item, d));
}
