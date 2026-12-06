// The street furniture of an Amsterdam detail tile at its mapped points: canal lanterns (lit after dusk), benches,
// bins, bike racks with a few bicycles, dark red-brown Amsterdammertjes, zebra crossings and traffic lights; fences,
// railings, walls and kerbs along the mapped barriers; and the low stone quay edge along every canal, with
// bollards where a street runs along it.
import { citySolids } from "../../../shared/layout/city-solids.ts";
import type { MapFurniture } from "../layout/city-map-data.ts";
import { WALK_Y, WATER_Y, WAY_Y } from "../layout/city-map-levels.ts";
import { amsterdamLantern } from "../layout/skin-amsterdam.ts";
import { drawBerlinGasLantern } from "../layout/skin-berlin-streetscape.ts";
import { florenceLantern } from "../layout/skin-florence.ts";
import { parisLantern } from "../layout/skin-paris.ts";
import { parkedFiets } from "../layout/amsterdam-fiets.ts";
import type { Point2 } from "../../../shared/layout/street-paths-graph.ts";
import { ribbonEdges } from "./city-backdrop-lines.ts";
import { rgb, type BackdropSink, type GroundSink } from "./city-backdrop-sink.ts";
import { Layer, PAINT } from "./city-ground-layers.ts";
import { surfaceOf } from "../../../shared/three/ground-shader.ts";
import { appendFaces, beam, block, edgeFace, jitter, post, seedAt, spots, stripPiece } from "./city-detail-parts.ts";
import { SIDEWALK_Y, wayFrame, wayProfile } from "./city-detail-streets.ts";
import type { DetailIndex, Line, NearestSegment, TileItems } from "./city-detail-index.ts";

const BOLLARD = rgb("#5e211b"), BOLLARD_CAP = rgb("#6f2a22"), WOOD = rgb("#8c6a48"), IRON = rgb("#2b2f2d");
const FLORENCE_BOLLARD = rgb("#737069"), FLORENCE_BOLLARD_CAP = rgb("#8c8880");
const PARIS_BOLLARD = rgb("#2e3236"), PARIS_BOLLARD_CAP = rgb("#3c4146");
const BERLIN_BOLLARD = rgb("#3a4b46"), BERLIN_BOLLARD_CAP = rgb("#4e605a");
const BIN = rgb("#34493c"), BIN_LID = rgb("#25302a"), BERLIN_BIN = rgb("#e85d1a"), BERLIN_BIN_LID = rgb("#3a3e42"), HOOP = rgb("#a3a7a6");
const SIGNAL_POLE = rgb("#2d302f"), SIGNAL_HEAD = rgb("#1b1d1c"), RED = rgb("#e0392c"), AMBER = rgb("#6a5120"), GREEN = rgb("#2a5a3a");
const FENCE = rgb("#2b302d"), RAILING = rgb("#3e4542"), WALL = rgb("#7c4c3b"), FLORENCE_WALL = rgb("#a87e55"), PARIS_WALL = rgb("#a69684"), BERLIN_WALL = rgb("#a69c8c"), WALL_CAP = rgb("#9e988e"), KERB = rgb("#a7a39a");
const COPING = rgb("#8f8a81"), FLORENCE_COPING = rgb("#a49784"), PARIS_COPING = rgb("#a69b8a"), BERLIN_COPING = rgb("#9e998e"), QUAY_WALL = rgb("#4b3930"), FLORENCE_QUAY_WALL = rgb("#8a755c"), PARIS_QUAY_WALL = rgb("#847a69"), BERLIN_QUAY_WALL = rgb("#7a7368");
const COPING_Y = WALK_Y + 0.004;
const LANTERN_SCALE = 0.56;

// The nearest way of a kind to a point, and its heading.
function nearestWay(index: DetailIndex, at: Point2, reach: number, drivable: boolean): (NearestSegment & { yaw: number }) | null {
  const found = drivable ? index.nearestRoad(at[0], at[1], reach) : index.nearest(at[0], at[1], reach, (items) => items.ways, index.wayLines);
  return found && { ...found, yaw: Math.atan2(found.along[1], found.along[0]) };
}

function lantern(sink: BackdropSink, [x, z]: Point2, city: string): void {
  const solids = citySolids(), base: [number, number, number] = [x, WALK_Y, z];
  if (city === "florence") florenceLantern(solids, { id: "", base, center: base, emission: base, radius: 0 }, LANTERN_SCALE, 1, 0);
  else if (city === "paris") parisLantern(solids, { id: "", base, center: base, emission: base, radius: 0 }, LANTERN_SCALE, 1, 0);
  else if (city === "berlin") drawBerlinGasLantern(solids, base, LANTERN_SCALE);
  else amsterdamLantern(solids, { id: "", base, center: base, emission: base, radius: 0 }, LANTERN_SCALE, 1, 0);
  appendFaces(sink, solids.faces);
}

function bollard(sink: BackdropSink, x: number, z: number, city: string, y = WALK_Y): void {
  const florence = city === "florence", paris = city === "paris", berlin = city === "berlin";
  const body = florence ? FLORENCE_BOLLARD : paris ? PARIS_BOLLARD : berlin ? BERLIN_BOLLARD : BOLLARD;
  const cap = florence ? FLORENCE_BOLLARD_CAP : paris ? PARIS_BOLLARD_CAP : berlin ? BERLIN_BOLLARD_CAP : BOLLARD_CAP;
  post(sink, x, y, z, florence ? 0.09 : 0.075, florence ? 0.31 : 0.33, body);
  post(sink, x, y + (florence ? 0.31 : 0.33), z, florence ? 0.075 : 0.06, 0.035, cap);
}

function bench(sink: BackdropSink, [x, z]: Point2, yaw: number): void {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  for (const u of [-0.27, 0.27]) block(sink, x + c * u, WALK_Y, z + s * u, 0.04, 0.18, 0.2, IRON, yaw);
  block(sink, x, WALK_Y + 0.18, z, 0.75, 0.03, 0.2, WOOD, yaw);
  block(sink, x - s * 0.1, WALK_Y + 0.24, z + c * 0.1, 0.75, 0.12, 0.025, WOOD, yaw);
}

function bin(sink: BackdropSink, [x, z]: Point2, yaw: number, city: string): void {
  const berlin = city === "berlin";
  block(sink, x, WALK_Y, z, 0.2, 0.36, 0.2, berlin ? BERLIN_BIN : BIN, yaw);
  block(sink, x, WALK_Y + 0.36, z, 0.22, 0.03, 0.22, berlin ? BERLIN_BIN_LID : BIN_LID, yaw);
}

// A row of inverted-U hoops across the street, with a few bicycles parked against them.
function bikeRack(sink: BackdropSink, [x, z]: Point2, yaw: number, seed: number): void {
  const c = Math.cos(yaw), s = Math.sin(yaw), hoops = 3 + (seed % 3), solids = citySolids();
  for (let k = 0; k < hoops; k++) {
    const u = (k - (hoops - 1) / 2) * 0.36, hx = x + c * u, hz = z + s * u;
    const foot = (v: number): [number, number] => [hx - s * v, hz + c * v];
    const [ax, az] = foot(-0.16), [bx, bz] = foot(0.16), top = WALK_Y + 0.32;
    beam(sink, [ax, WALK_Y, az], [ax, top, az], 0.025, HOOP);
    beam(sink, [bx, WALK_Y, bz], [bx, top, bz], 0.025, HOOP);
    beam(sink, [ax, top, az], [bx, top, bz], 0.025, HOOP);
    if ((seed >>> (k + 3)) % 3 !== 0) parkedFiets(solids, hx + c * 0.1, WALK_Y, hz + s * 0.1, yaw + Math.PI / 2);
  }
  appendFaces(sink, solids.faces);
}

// Zebra stripes across the nearest road at a crossing point.
function zebra(ground: GroundSink, index: DetailIndex, at: Point2): void {
  const road = nearestWay(index, at, 2.2, true);
  if (!road) return;
  const profile = wayProfile(index.ways[road.line]!), [dx, dz] = road.along, [cx, cz] = road.foot, paint = surfaceOf(PAINT.surface);
  for (let v = -profile.half + 0.16; v <= profile.half - 0.12; v += 0.4) {
    const corner = (u: number, w: number): [number, number, number] => [cx + dx * u - dz * w, profile.paint, cz + dz * u + dx * w];
    ground.quad(Layer.paint, corner(-0.55, v), corner(0.55, v), corner(0.55, v + 0.2), corner(-0.55, v + 0.2), PAINT.color, paint);
  }
}

// Traffic lights on both sides of the nearest road, and the stop line across it.
function signals(sink: BackdropSink, ground: GroundSink, index: DetailIndex, at: Point2, seed: number): void {
  const road = nearestWay(index, at, 3, true);
  if (!road) return;
  const profile = wayProfile(index.ways[road.line]!), [dx, dz] = road.along, [cx, cz] = road.foot;
  const line = (u: number, w: number): [number, number, number] => [cx + dx * u - dz * w, profile.paint, cz + dz * u + dx * w];
  ground.quad(Layer.paint, line(-0.04, -profile.half), line(0.04, -profile.half), line(0.04, profile.half), line(-0.04, profile.half),
    PAINT.color, surfaceOf(PAINT.surface));
  const red = seed % 2 === 0;
  for (const side of [1, -1]) {
    const w = side * (profile.half + 0.22), x = cx - dz * w, z = cz + dx * w, top = WALK_Y + 1.15;
    beam(sink, [x, WALK_Y, z], [x, top + 0.32, z], 0.04, SIGNAL_POLE);
    block(sink, x, top, z, 0.09, 0.34, 0.11, SIGNAL_HEAD, road.yaw);
    // The lamps face the traffic coming along the road on this side.
    const face = side * 0.06, lx = x - dx * face, lz = z - dz * face;
    for (const [k, color] of [[2, red ? RED : AMBER], [1, AMBER], [0, red ? GREEN : rgb("#39d16a")]] as const)
      block(sink, lx, top + 0.04 + k * 0.1, lz, 0.02, 0.07, 0.07, color, road.yaw);
  }
}

function furniture(sink: BackdropSink, ground: GroundSink, index: DetailIndex, item: MapFurniture): void {
  const seed = seedAt(item.at[0], item.at[1], 17), city = index.map.city;
  switch (item.kind) {
    case "lamp":
      lantern(sink, item.at, city);
      return;
    case "bollard":
      bollard(sink, item.at[0], item.at[1], city);
      return;
    case "crossing":
      zebra(ground, index, item.at);
      return;
    case "signals":
      signals(sink, ground, index, item.at, seed);
      return;
    default: {
      const road = nearestWay(index, item.at, 6, false), yaw = road?.yaw ?? (seed % 628) / 100;
      if (item.kind === "bench") bench(sink, item.at, yaw);
      else if (item.kind === "bin") bin(sink, item.at, yaw, city);
      else bikeRack(sink, item.at, yaw, seed);
    }
  }
}

function barrier(sink: BackdropSink, index: DetailIndex, n: number, segments: readonly number[]): void {
  const { kind } = index.barriers[n]!, line = index.barrierLines[n]!;
  if (kind === "wall" || kind === "kerb") {
    const half = kind === "wall" ? 0.07 : 0.04, top = kind === "wall" ? WALK_Y + 0.55 : SIDEWALK_Y;
    const [left, right] = ribbonEdges(line.points, half);
    for (const i of segments) {
      stripPiece(sink, left, right, i, 0, 1, top, kind === "wall" ? WALL_CAP : KERB);
      const wallTone = index.map.city === "florence" ? FLORENCE_WALL : index.map.city === "paris" ? PARIS_WALL : index.map.city === "berlin" ? BERLIN_WALL : WALL;
      for (const edge of [left, right]) edgeFace(sink, edge, i, WAY_Y, top, kind === "wall" ? jitter(wallTone, n, 0.05) : KERB);
    }
    return;
  }
  const height = kind === "fence" ? 0.5 : 0.4, color = kind === "fence" ? FENCE : RAILING, every = kind === "fence" ? 1 : 0.6;
  for (const i of segments) {
    const a = line.points[i]!, b = line.points[i + 1]!;
    for (const h of kind === "fence" ? [0.15, 0.45] : [0.38]) beam(sink, [a[0], WALK_Y + h, a[1]], [b[0], WALK_Y + h, b[1]], 0.025, color);
    for (const [t] of spots(line.at, i, every)) {
      const x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
      beam(sink, [x, WALK_Y, z], [x, WALK_Y + height, z], 0.035, color);
    }
  }
}

// The stone coping on the bank side of a canal's edge, its brick face down to the water, and bollards along it
// where a street runs beside it.
function quay(sink: BackdropSink, index: DetailIndex, n: number, segments: readonly number[]): void {
  const line: Line = index.quayLines[n]!, water = index.quayWater[n]!, city = index.map.city;
  const florence = city === "florence", paris = city === "paris", berlin = city === "berlin";
  const [left, right] = ribbonEdges(line.points, 0.09, -water * 0.09), edge = water > 0 ? left : right;
  for (const i of segments) {
    stripPiece(sink, left, right, i, 0, 1, COPING_Y, florence ? FLORENCE_COPING : paris ? PARIS_COPING : berlin ? BERLIN_COPING : COPING);
    edgeFace(sink, edge, i, WATER_Y, COPING_Y, florence ? FLORENCE_QUAY_WALL : paris ? PARIS_QUAY_WALL : berlin ? BERLIN_QUAY_WALL : QUAY_WALL);
    for (const [t] of spots(line.at, i, 1.7)) {
      const [at, along] = wayFrame(line, i, t), x = at[0] + along[1] * water * 0.4, z = at[1] - along[0] * water * 0.4;
      if (nearestWay(index, [x, z], 2.6, true)) bollard(sink, x, z, city, COPING_Y - 0.004);
    }
  }
}

/** The furniture, barriers and quays of one tile. */
export function drawDetailFurniture(sink: BackdropSink, ground: GroundSink, index: DetailIndex, items: TileItems): void {
  for (const { line, segments } of items.quays) quay(sink, index, line, segments);
  for (const { line, segments } of items.barriers) barrier(sink, index, line, segments);
  for (const item of items.furniture) furniture(sink, ground, index, item);
}
