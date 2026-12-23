// Stands the parked bicycles of the Amsterdam street bake: along the real bridge railings, at the rack hoops and by the
// street trees. Each one is tried with the body its model has where the tile draws it, so no bicycle stands inside a
// railing, a hoop, a post, a bench, a car or another bicycle.
import type { Point2 } from "../src/worlds/shared/layout/index.ts";
import type { CityMap } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { onWater } from "../src/worlds/engines/street/layout/city-bridge-arches.ts";
import { onBridgeDeck } from "../src/worlds/engines/street/layout/city-bridge-decks.ts";
import { CITY_UNIT } from "../src/worlds/engines/street/layout/city-map-format.ts";
import type { StreetAssetKind, StreetPlacement } from "../src/worlds/engines/street/layout/city-map-street.ts";
import { deckWidth, wayHalfWidth } from "../src/worlds/engines/street/layout/city-map-way-width.ts";
import { projectOnSegment } from "../src/worlds/engines/street/layout/city-map-plane.ts";
import type { WaySurfaceQuery } from "../src/worlds/engines/street/layout/street-car-geometry.ts";
import type { BackdropSink } from "../src/worlds/engines/street/three/city-backdrop-sink.ts";
import { drawAmsterdamStreetItems } from "../src/worlds/engines/street/three/city-street-props.ts";
import { type BodyGrid, placedBody } from "../src/worlds/engines/street/three/street-prop-bodies.ts";
import type { TileProp } from "../src/worlds/shared/three/index.ts";
import { hash2d, rand01 } from "./city-map-bake-street-fetch.ts";

const BIKE_KINDS: readonly StreetAssetKind[] = ["bike-omafiets", "bike-omafiets-green", "bike-omafiets-red", "bike-vintage", "bike-vintage-blue", "bike-road", "bike-road-cream"];
// How far from a railing a bicycle may reach into the deck, and the air between two bodies, in metres.
const RAIL_REACH_M = 1.8, LANE_REACH_M = 0.25, AIR_M = 0.02;
// Where the two wheels stand, with the room rounding to a centimetre takes.
const wheelsAt = (...along: number[]) => along.flatMap((l) => [[l, -0.02], [l, 0.02]] as const);
const WHEELS_M = wheelsAt(-0.59, -0.53, 0.53, 0.59), CARGO_WHEELS_M = wheelsAt(-0.83, -0.77, 0.86, 0.92), LEVEL = 0.01 / CITY_UNIT;
const HALF_LENGTH_M = 0.93, HALF_WIDTH_M = 0.31;
const at = (v: number): number => v / CITY_UNIT;

export interface BikeStreet {
  readonly map: CityMap;
  readonly ways: WaySurfaceQuery;
  /** Everything already standing: cars, posts, benches, hoops, railings and tree trunks. Bicycles join it. */
  readonly bodies: BodyGrid;
  /** The ground the bodies of moving vehicles sweep. */
  readonly moving: BodyGrid;
  readonly railings: readonly TileProp[];
  readonly hoops: readonly TileProp[];
  /** Whether a bicycle's middle may stand here (trees, cars, tracks, stops, roads, walls). */
  spotClear(x: number, z: number, onBridge: boolean): boolean;
  nearBridge(x: number, z: number): boolean;
  /** The height of the drawn ground, undefined where there is none. */
  height(x: number, z: number): number | undefined;
  /** Rounds a place to the centimetres the tile file keeps. */
  kept(kind: StreetAssetKind, x: number, z: number, yaw: number, y: number): StreetPlacement;
  put(kind: StreetAssetKind, x: number, z: number, yaw: number, y: number): void;
}

/** One placement as the street tile draws it. */
export function drawnProp(map: CityMap, item: StreetPlacement, group: "bikes" | "furniture"): TileProp {
  const sink = { props: [] as TileProp[], cars: [], city: map.city } as unknown as BackdropSink;
  drawAmsterdamStreetItems(sink, map, [], [], [], group === "bikes" ? [item] : [], group === "furniture" ? [item] : [], []);
  return sink.props[0]!;
}

/** Stands every bicycle and returns how many there are on bridges, at racks and by trees. */
export function placeBikes(street: BikeStreet): { rails: number; racks: number; trees: number } {
  const { map, ways, bodies } = street, count = { rails: 0, racks: 0, trees: 0 };
  const lanes = map.ways.filter((w) => w.bridge && ["main", "busway", "street", "service"].includes(w.kind));
  const near = new Map<string, (readonly [Point2, Point2, number])[]>(), CELL = 16;
  for (const w of lanes) for (let i = 0; i + 1 < w.points.length; i++) {
    const a = w.points[i]!, b = w.points[i + 1]!, half = wayHalfWidth(w), cell = (v: number): number => Math.floor(v / CELL);
    for (let cx = cell(Math.min(a[0], b[0]) - half); cx <= cell(Math.max(a[0], b[0]) + half); cx++)
      for (let cz = cell(Math.min(a[1], b[1]) - half); cz <= cell(Math.max(a[1], b[1]) + half); cz++) {
        const key = `${cx}_${cz}`, list = near.get(key);
        if (list) list.push([a, b, half]); else near.set(key, [[a, b, half]]);
      }
  }
  // How far a point reaches into the carriageway of a bridge, in metres.
  const inLane = (x: number, z: number): number => {
    let deep = 0;
    for (const [a, b, half] of near.get(`${Math.floor(x / CELL)}_${Math.floor(z / CELL)}`) ?? []) deep = Math.max(deep, (half - projectOnSegment([x, z], a, b).distance) * CITY_UNIT);
    return deep;
  };
  const stands = (kind: StreetAssetKind, x: number, z: number, yaw: number): boolean => {
    const onBridge = onBridgeDeck(map, x, z);
    if (!street.spotClear(x, z, onBridge)) return false;
    const c = Math.cos(yaw), s = Math.sin(yaw), long = kind === "bike-cargo" ? 1.15 : HALF_LENGTH_M;
    for (const u of [-1, -0.5, 0, 0.5, 1]) for (const v of [-1, 1]) {
      const px = x + at(c * u * long - s * v * HALF_WIDTH_M), pz = z + at(s * u * long + c * v * HALF_WIDTH_M);
      if (onBridgeDeck(map, px, pz)) { if (inLane(px, pz) > LANE_REACH_M) return false; continue; }
      if (onWater(map, px, pz) || ways.onDrivableRoad(px, pz) || ways.onCycleway(px, pz) || ways.onPlatform(px, pz)) return false;
    }
    // Both wheels stand on the same level.
    const y = street.height(x, z), wheels = (kind === "bike-cargo" ? CARGO_WHEELS_M : WHEELS_M).map(([l, w]) => street.height(x + at(c * l - s * w), z + at(s * l + c * w)));
    if (y === undefined || wheels.some((h) => h === undefined || Math.abs(h - y) > LEVEL)) return false;
    const body = placedBody(drawnProp(map, street.kept(kind, x, z, yaw, y), "bikes"));
    if (bodies.meets(body, AIR_M) || street.moving.meets(body, AIR_M)) return false;
    bodies.add(body);
    street.put(kind, x, z, yaw, y);
    return true;
  };
  const kindOf = (seed: number, cargo: number): StreetAssetKind => (seed >>> 9) % cargo === 0 ? "bike-cargo" : BIKE_KINDS[(seed >>> 4) % BIKE_KINDS.length]!;

  // Decks between bridge railings: how far a parked bicycle may reach in from the railing.
  const bridges = map.ways.filter((w) => w.bridge && w.points.length > 1);
  const roomAt = (x: number, z: number): number => {
    let room = RAIL_REACH_M;
    for (const w of bridges) for (let i = 0; i + 1 < w.points.length; i++) {
      const half = deckWidth(w) / 2;
      if (projectOnSegment([x, z], w.points[i]!, w.points[i + 1]!).distance < half + at(0.3)) room = Math.min(room, half * 2 * CITY_UNIT * 0.24);
    }
    return room;
  };
  for (const rail of street.railings) {
    const [x, , z] = rail.at, ux = Math.cos(rail.yaw), uz = Math.sin(rail.yaw), nx = -uz, nz = ux;
    const inside = ([1, -1] as const).filter((side) => onBridgeDeck(map, x + nx * side * at(0.7), z + nz * side * at(0.7)));
    const room = inside.length === 1 ? roomAt(x, z) : 0;
    if (room < 0.7) continue;
    // Neighbours stand alike, as people park beside each other: each stretch has its own density and slant.
    const stretch = hash2d(Math.floor(x / 2.6), Math.floor(z / 2.6), 401), full = 0.45 + rand01(stretch) * 0.55;
    const slant = (0.35 + rand01(stretch ^ 0x3131) * 0.75) * ((stretch >>> 7) & 1 ? 1 : -1), side = inside[0]!;
    for (let k = 0; k < 4; k++) {
      const s = hash2d(x + k * 0.31, z - k * 0.17, 410 + k);
      if (rand01(s ^ 0x4444) > full) continue;
      const along = (k + 0.5) / 4 * at(1.44) - at(0.72), kind = kindOf(s, 40);
      const nose = (s >>> 13) % 4 === 0 ? Math.PI : 0, jitter = (rand01(s ^ 0x7777) - 0.5) * 0.22;
      place: for (const turn of [slant, slant * 0.6, 0.12]) {
        const yaw = rail.yaw + side * (turn + jitter) + nose, bend = Math.abs(turn + jitter);
        const depth = Math.sin(bend) * HALF_LENGTH_M + Math.cos(bend) * HALF_WIDTH_M;
        for (let off = depth * 0.8 + 0.05; off + depth <= room; off += 0.09) {
          if (stands(kind, x + ux * along + nx * side * at(off), z + uz * along + nz * side * at(off), yaw)) { count.rails++; break place; }
        }
      }
    }
  }

  // One bicycle on either side of a hoop, in line with it.
  for (const hoop of street.hoops) {
    const [x, , z] = hoop.at, ux = Math.cos(hoop.yaw), uz = Math.sin(hoop.yaw);
    for (const side of [-1, 1] as const) {
      const s = hash2d(x + side * 0.19, z - side * 0.13, 509);
      if (rand01(s ^ 0x2468) > 0.78) continue;
      const kind = kindOf(s, 24), slide = (rand01(s) - 0.5) * 0.5, yaw = hoop.yaw + Math.PI / 2 + ((s >>> 7) & 1 ? Math.PI : 0) + (rand01(s ^ 0x3333) - 0.5) * 0.12;
      for (const off of [0.2, 0.27, 0.34, 0.42, 0.5]) {
        if (stands(kind, x + ux * side * at(off) - uz * at(slide), z + uz * side * at(off) + ux * at(slide), yaw)) { count.racks++; break; }
      }
    }
  }

  for (const [tx, tz] of map.trees) {
    const s = hash2d(tx, tz, 601), nearBridge = street.nearBridge(tx, tz);
    if (!nearBridge && (s % 4) !== 0) continue;
    const cluster = nearBridge ? 3 + (s % 4) : 1, baseAng = rand01(s ^ 0x1111) * Math.PI * 2;
    for (let c = 0; c < cluster; c++) {
      const sc = hash2d(tx + c * 0.23, tz - c * 0.17, 610 + c), kind = kindOf(sc, 12);
      const ang = baseAng + (c - (cluster - 1) * 0.5) * 0.52 + (rand01(sc ^ 0x1234) - 0.5) * 0.25;
      const turn = ang + Math.PI * 0.5 + (rand01(sc ^ 0x2222) - 0.5) * 0.45;
      for (const more of [0, 0.35, 0.7]) {
        const rad = at(1.08 + rand01(sc ^ 0x4321) * 0.62 + more);
        if (stands(kind, tx + Math.cos(ang) * rad, tz + Math.sin(ang) * rad, turn)) { count.trees++; break; }
      }
    }
  }
  return count;
}
