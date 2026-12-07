// The street furniture of an Amsterdam detail tile at its mapped points: canal lanterns (lit after dusk), benches,
// bins, bike racks with a few bicycles, dark red-brown Amsterdammertjes, zebra crossings and traffic lights; fences,
// railings, walls and kerbs along the mapped barriers; and the low stone quay edge along every canal, with
// bollards where a street runs along it.
import { citySolids, illuminated } from "../../../shared/layout/city-solids.ts";
import type { MapFurniture } from "../layout/city-map-data.ts";
import { WALK_Y, WATER_Y, WAY_Y } from "../layout/city-map-levels.ts";
import { amsterdamLantern } from "../layout/skin-amsterdam.ts";
import { drawBerlinGasLantern } from "../layout/skin-berlin-streetscape.ts";
import { florenceLantern } from "../layout/skin-florence.ts";
import { parisLantern } from "../layout/skin-paris.ts";
import { tokyoLampPost } from "../layout/skin-tokyo-streetscape.ts";
import { parkedFiets } from "../layout/amsterdam-fiets.ts";
import type { Point2 } from "../../../shared/layout/street-paths-graph.ts";
import { ribbonEdges } from "./city-backdrop-lines.ts";
import { rgb, type BackdropSink, type GroundSink } from "./city-backdrop-sink.ts";
import { groundPalette, Layer } from "./city-ground-layers.ts";
import { cityPalette, type DetailPalette } from "./city-palettes.ts";
import { terrainLayerLift } from "./city-backdrop-terrain.ts";
import { surfaceOf } from "../../../shared/three/ground-shader.ts";
import { appendFaces, beam, block, edgeFace, jitter, post, seedAt, spots, stripPiece } from "./city-detail-parts.ts";
import { SIDEWALK_Y, wayFrame, wayProfile } from "./city-detail-streets.ts";
import type { DetailIndex, Line, NearestSegment, TileItems } from "./city-detail-index.ts";

const BOLLARD = rgb("#5e211b"), BOLLARD_CAP = rgb("#6f2a22"), WOOD = rgb("#8c6a48"), IRON = rgb("#2b2f2d");
const FLORENCE_BOLLARD = rgb("#737069"), FLORENCE_BOLLARD_CAP = rgb("#8c8880");
const PARIS_BOLLARD = rgb("#2e3236"), PARIS_BOLLARD_CAP = rgb("#3c4146");
const BERLIN_BOLLARD = rgb("#3a4b46"), BERLIN_BOLLARD_CAP = rgb("#4e605a");
const BIN = rgb("#34493c"), BIN_LID = rgb("#25302a"), BERLIN_BIN = rgb("#e85d1a"), BERLIN_BIN_LID = rgb("#3a3e42"), HOOP = rgb("#a3a7a6");
const SIGNAL_POLE = rgb("#2d302f"), SIGNAL_HEAD = rgb("#1b1d1c"), RED = rgb("#e0392c"), AMBER = rgb("#6a5120"), GREEN = rgb("#2a5a3a"), GO = rgb("#39d16a");
const TENJI = rgb("#f2c900");
const FENCE = rgb("#2b302d"), RAILING = rgb("#3e4542"), WALL = rgb("#7c4c3b"), FLORENCE_WALL = rgb("#a87e55"), PARIS_WALL = rgb("#a69684"), BERLIN_WALL = rgb("#a69c8c"), WALL_CAP = rgb("#9e988e"), KERB = rgb("#a7a39a");
const COPING = rgb("#8f8a81"), FLORENCE_COPING = rgb("#a49784"), PARIS_COPING = rgb("#a69b8a"), BERLIN_COPING = rgb("#9e998e"), QUAY_WALL = rgb("#4b3930"), FLORENCE_QUAY_WALL = rgb("#8a755c"), PARIS_QUAY_WALL = rgb("#847a69"), BERLIN_QUAY_WALL = rgb("#7a7368");
const COPING_Y = WALK_Y + 0.004;
const LANTERN_SCALE = 0.56;

// The nearest way of a kind to a point, and its heading.
function nearestWay(index: DetailIndex, at: Point2, reach: number, drivable: boolean): (NearestSegment & { yaw: number }) | null {
  const found = drivable ? index.nearestRoad(at[0], at[1], reach) : index.nearest(at[0], at[1], reach, (items) => items.ways, index.wayLines);
  return found && { ...found, yaw: Math.atan2(found.along[1], found.along[0]) };
}

function lantern(sink: BackdropSink, [x, z]: Point2, city: string, y = WALK_Y): void {
  const solids = citySolids(), base: [number, number, number] = [x, y, z];
  const customLamp = cityPalette(city).lamp;
  if (customLamp) customLamp(solids, base, LANTERN_SCALE);
  else if (city === "florence") florenceLantern(solids, { id: "", base, center: base, emission: base, radius: 0 }, LANTERN_SCALE, 1, 0);
  else if (city === "paris") parisLantern(solids, { id: "", base, center: base, emission: base, radius: 0 }, LANTERN_SCALE, 1, 0);
  else if (city === "berlin") drawBerlinGasLantern(solids, base, LANTERN_SCALE);
  else if (city === "tokyo") tokyoLampPost(solids, base, 0.72, 1, 0);
  else amsterdamLantern(solids, { id: "", base, center: base, emission: base, radius: 0 }, LANTERN_SCALE, 1, 0);
  appendFaces(sink, solids.faces);
}

function bollard(sink: BackdropSink, x: number, z: number, city: string, d: DetailPalette, y = WALK_Y): void {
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

function bench(sink: BackdropSink, [x, z]: Point2, yaw: number, d: DetailPalette, y = WALK_Y): void {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const iron = d.style === "tokyo" ? d.iron : IRON, wood = d.style === "tokyo" ? d.wood : WOOD;
  for (const u of [-0.27, 0.27]) block(sink, x + c * u, y, z + s * u, 0.04, 0.18, 0.2, iron, yaw);
  block(sink, x, y + 0.18, z, 0.75, 0.03, 0.2, wood, yaw);
  block(sink, x - s * 0.1, y + 0.24, z + c * 0.1, 0.75, 0.12, 0.025, wood, yaw);
}

function bin(sink: BackdropSink, [x, z]: Point2, yaw: number, city: string, d: DetailPalette, seed: number, y = WALK_Y): void {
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

// A row of inverted-U hoops across the street, with a few bicycles parked against them.
function bikeRack(sink: BackdropSink, [x, z]: Point2, yaw: number, seed: number, d: DetailPalette, y = WALK_Y): void {
  const c = Math.cos(yaw), s = Math.sin(yaw), hoops = 3 + (seed % 3), solids = citySolids();
  const hoop = d.style === "tokyo" ? d.hoop : HOOP;
  for (let k = 0; k < hoops; k++) {
    const u = (k - (hoops - 1) / 2) * 0.36, hx = x + c * u, hz = z + s * u;
    const foot = (v: number): [number, number] => [hx - s * v, hz + c * v];
    const [ax, az] = foot(-0.16), [bx, bz] = foot(0.16), top = y + 0.32;
    beam(sink, [ax, y, az], [ax, top, az], 0.025, hoop);
    beam(sink, [bx, y, bz], [bx, top, bz], 0.025, hoop);
    beam(sink, [ax, top, az], [bx, top, bz], 0.025, hoop);
    if ((seed >>> (k + 3)) % 3 !== 0) parkedFiets(solids, hx + c * 0.1, y, hz + s * 0.1, yaw + Math.PI / 2);
  }
  appendFaces(sink, solids.faces);
}

// Zebra stripes across the nearest road, or raised stone stepping-stones for historical skins.
function zebra(sink: BackdropSink, ground: GroundSink, index: DetailIndex, at: Point2, d: DetailPalette): void {
  const road = nearestWay(index, at, 2.2, true);
  if (!road) return;
  const profile = wayProfile(index.ways[road.line]!), [dx, dz] = road.along, [cx, cz] = road.foot;
  if (cityPalette(index.map.city).crossingStyle === "stepping-stones") {
    const lift = index.map.hasTerrain ? terrainLayerLift(Layer.main) : 0;
    const stoneColor = d.style === "classical" ? rgb("#8a857e") : d.kerb;
    // Raised oval/chamfered Roman stepping stones (pondera) spaced with cart-wheel ruts between them.
    const usable = Math.max(0.6, profile.half * 2 - 0.7);
    const stones = Math.max(2, Math.min(4, Math.round(usable / 0.85)));
    for (let k = 0; k < stones; k++) {
      const v = stones === 1 ? 0 : -usable * 0.42 + (usable * 0.84 * k) / (stones - 1);
      const sx = cx - dz * v, sz = cz + dx * v;
      const sy = WAY_Y + lift + index.map.groundOffset(sx, sz);
      block(sink, sx, sy, sz, 0.44, 0.14, 0.28, stoneColor, road.yaw);
      block(sink, sx, sy + 0.14, sz, 0.36, 0.03, 0.22, d.kerb, road.yaw);
    }
    return;
  }
  const paintLook = groundPalette(index.map.city).paint, paint = surfaceOf(paintLook.surface);
  const halfLen = d.style === "tokyo" ? 0.85 : 0.55;
  for (let v = -profile.half + 0.16; v <= profile.half - 0.12; v += 0.4) {
    const corner = (u: number, w: number): [number, number, number] => [cx + dx * u - dz * w, profile.paint, cz + dz * u + dx * w];
    ground.quad(Layer.paint, corner(-halfLen, v), corner(halfLen, v), corner(halfLen, v + 0.2), corner(-halfLen, v + 0.2), paintLook.color, paint);
  }
  if (d.style === "tokyo") {
    // Crisp white stop bars ahead of the zebra crossing and yellow tenji tactile strips at both sidewalk approaches.
    for (const side of [-1, 1] as const) {
      const stopU = side * (halfLen + 0.34);
      const stop = (du: number, w: number): [number, number, number] => [cx + dx * (stopU + du) - dz * w, profile.paint, cz + dz * (stopU + du) + dx * w];
      ground.quad(Layer.paint, stop(-0.06, -profile.half + 0.08), stop(0.06, -profile.half + 0.08), stop(0.06, profile.half - 0.08), stop(-0.06, profile.half - 0.08), paintLook.color, paint);
      const w = side * (profile.half + 0.24);
      const corner = (u: number, dw: number): [number, number, number] => [cx + dx * u - dz * (w + dw), SIDEWALK_Y + 0.002, cz + dz * u + dx * (w + dw)];
      ground.quad(Layer.paint, corner(-halfLen, -0.11), corner(halfLen, -0.11), corner(halfLen, 0.11), corner(-halfLen, 0.11), TENJI, paint);
    }
  }
}

// Traffic lights on both sides of the nearest road, and the stop line across it.
function signals(sink: BackdropSink, ground: GroundSink, index: DetailIndex, at: Point2, seed: number, d: DetailPalette): void {
  const road = nearestWay(index, at, 3, true);
  if (!road) return;
  const profile = wayProfile(index.ways[road.line]!), [dx, dz] = road.along, [cx, cz] = road.foot;
  const paintLook = groundPalette(index.map.city).paint;
  const line = (u: number, w: number): [number, number, number] => [cx + dx * u - dz * w, profile.paint, cz + dz * u + dx * w];
  ground.quad(Layer.paint, line(-0.04, -profile.half), line(0.04, -profile.half), line(0.04, profile.half), line(-0.04, profile.half),
    paintLook.color, surfaceOf(paintLook.surface));
  const red = seed % 2 === 0;
  const pole = d.style === "tokyo" ? d.signalPole : SIGNAL_POLE, head = d.style === "tokyo" ? d.signalHead : SIGNAL_HEAD;
  for (const side of [1, -1]) {
    const w = side * (profile.half + 0.22), x = cx - dz * w, z = cz + dx * w, top = WALK_Y + 1.15;
    beam(sink, [x, WALK_Y, z], [x, top + 0.32, z], 0.04, pole);
    if (d.style === "tokyo") {
      // Horizontal Japanese 3-lens shingo head on a cantilever arm over the carriageway.
      const armX = x + dz * side * 0.45, armZ = z - dx * side * 0.45;
      beam(sink, [x, top + 0.24, z], [armX, top + 0.24, armZ], 0.03, pole);
      block(sink, armX, top + 0.14, armZ, 0.1, 0.13, 0.38, head, road.yaw);
      const face = side * 0.055, lx = armX - dx * face, lz = armZ - dz * face;
      for (const [k, color] of [[-1, red ? GREEN : GO], [0, AMBER], [1, red ? RED : AMBER]] as const)
        block(sink, lx - dz * k * 0.11, top + 0.17, lz + dx * k * 0.11, 0.02, 0.07, 0.07, color, road.yaw);
      continue;
    }
    block(sink, x, top, z, 0.09, 0.34, 0.11, head, road.yaw);
    // The lamps face the traffic coming along the road on this side.
    const face = side * 0.06, lx = x - dx * face, lz = z - dz * face;
    for (const [k, color] of [[2, red ? RED : AMBER], [1, AMBER], [0, red ? GREEN : GO]] as const)
      block(sink, lx, top + 0.04 + k * 0.1, lz, 0.02, 0.07, 0.07, color, road.yaw);
  }
}

function furniture(sink: BackdropSink, ground: GroundSink, index: DetailIndex, item: MapFurniture, d: DetailPalette): void {
  const seed = seedAt(item.at[0], item.at[1], 17), city = index.map.city;
  const dy = index.map.hasTerrain ? index.map.groundOffset(item.at[0], item.at[1]) + terrainLayerLift(Layer.sidewalk) : 0;
  switch (item.kind) {
    case "lamp":
      lantern(sink, item.at, city, WALK_Y + dy);
      return;
    case "bollard":
      bollard(sink, item.at[0], item.at[1], city, d, WALK_Y + dy);
      return;
    case "crossing":
      zebra(sink, ground, index, item.at, d);
      return;
    case "signals":
      signals(sink, ground, index, item.at, seed, d);
      return;
    default: {
      const road = nearestWay(index, item.at, 6, false), yaw = road?.yaw ?? (seed % 628) / 100;
      if (item.kind === "bench") bench(sink, item.at, yaw, d, WALK_Y + dy);
      else if (item.kind === "bin") bin(sink, item.at, yaw, city, d, seed, WALK_Y + dy);
      else bikeRack(sink, item.at, yaw, seed, d, WALK_Y + dy);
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
    for (const i of segments) {
      const a = line.points[i], b = line.points[i + 1];
      const dh = terrain && a && b ? liftAt([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]) : 0;
      const top = topBase + dh;
      stripPiece(sink, left, right, i, 0, 1, top, kind === "wall" ? cap : kerb);
      for (const edge of [left, right]) edgeFace(sink, edge, i, WAY_Y + dh, top, kind === "wall" ? jitter(wallTone, n, 0.05) : kerb);
    }
    return;
  }
  const height = kind === "fence" ? 0.5 : 0.4;
  const color = kind === "fence" ? (city === "tokyo" ? d.fence : FENCE) : (city === "tokyo" ? d.railing : RAILING);
  const every = kind === "fence" ? 1 : 0.6;
  for (const i of segments) {
    const a = line.points[i]!, b = line.points[i + 1]!;
    const da = liftAt(a), db = liftAt(b);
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
  const coping = themed ? d.coping : florence ? FLORENCE_COPING : paris ? PARIS_COPING : berlin ? BERLIN_COPING : COPING;
  const quayWall = themed ? d.quayWall : florence ? FLORENCE_QUAY_WALL : paris ? PARIS_QUAY_WALL : berlin ? BERLIN_QUAY_WALL : QUAY_WALL;
  const [left, right] = ribbonEdges(line.points, 0.09, -water * 0.09), edge = water > 0 ? left : right;
  const terrain = index.map.hasTerrain;
  for (const i of segments) {
    const a = line.points[i], b = line.points[i + 1];
    const dh = terrain && a && b ? index.map.groundOffset((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) + terrainLayerLift(Layer.quay) : 0;
    const topY = COPING_Y + dh;
    stripPiece(sink, left, right, i, 0, 1, topY, coping);
    edgeFace(sink, edge, i, WATER_Y, topY, quayWall);
    if (!d.quayBollards) continue;
    for (const [t] of spots(line.at, i, 1.7)) {
      const [at, along] = wayFrame(line, i, t), x = at[0] + along[1] * water * 0.4, z = at[1] - along[0] * water * 0.4;
      if (nearestWay(index, [x, z], 2.6, true)) bollard(sink, x, z, city, d, topY - 0.004);
    }
  }
}

/** The furniture, barriers and quays of one tile. */
export function drawDetailFurniture(sink: BackdropSink, ground: GroundSink, index: DetailIndex, items: TileItems): void {
  const d = cityPalette(index.map.city).detail;
  for (const { line, segments } of items.quays) quay(sink, index, line, segments, d);
  for (const { line, segments } of items.barriers) barrier(sink, index, line, segments, d);
  for (const item of items.furniture) furniture(sink, ground, index, item, d);
}
