// How near a plant of a yard stands to walls, water, roads, rails and other trunks in the Detailed look.
import { boxCells, inFootprint, type Point2 } from "../../../shared/layout/index.ts";
import { renderLook } from "../../../core/index.ts";
import { onWater } from "./city-bridge-arches.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT, WAY_BRIDGE, WAY_TUNNEL, type RailKind } from "./city-map-format.ts";
import { boxOf, projectOnSegment } from "./city-map-plane.ts";
import type { HouseShape } from "./city-map-street.ts";
import { decodeYards, type CityYards } from "./city-map-yards.ts";
import { streetIndex } from "./city-street-tiles.ts";
import { DRIVABLE_WAYS, wayHalfWidth } from "./city-map-way-width.ts";
import { housesOf, yardsOf } from "./city-yards-detailed.ts";

const joinedYards = new WeakMap<CityYards, CityYards>();
const reshapedHouses = new WeakMap<readonly HouseShape[], readonly MapBuilding[]>();

export function detailedYardsOf(map: CityMap): CityYards | undefined {
  const own = map.yards, more = renderLook() === "detailed" ? streetIndex(map.city)?.yards?.more : undefined;
  if (!own || !more) return own;
  let all = joinedYards.get(own);
  if (!all) {
    const added = decodeYards(more), first = <T>(a: readonly T[], b: readonly T[]): T[] => [...a, ...b];
    joinedYards.set(own, all = {
      ...own,
      patches: first(own.patches, added.patches), dividers: first(own.dividers, added.dividers), sheds: first(own.sheds, added.sheds),
      trees: first(own.trees, added.trees), shrubs: first(own.shrubs, added.shrubs), props: first(own.props, added.props),
      inPrivateYard: (x, z) => own.inPrivateYard(x, z) || added.inPrivateYard(x, z),
    });
  }
  return all;
}

export function detailedHousesOf(map: CityMap): readonly MapBuilding[] {
  const shapes = renderLook() === "detailed" ? streetIndex(map.city)?.yards?.houses : undefined;
  if (!shapes?.length) return map.buildings;
  const made = reshapedHouses.get(shapes);
  if (made) return made;
  const houses = [...map.buildings];
  for (const { index, ring, top } of shapes) {
    const b = houses[index];
    if (!b) continue;
    const box = boxOf(ring);
    houses[index] = { ...b, rings: [[...ring]], top, box, centre: [(box[0] + box[1]) / 2, (box[2] + box[3]) / 2] };
  }
  reshapedHouses.set(shapes, houses);
  return houses;
}

const RAIL_HALF_M: Readonly<Record<RailKind, number>> = { rail: 1.6, metro: 1.4, tram: 1.2 };
const SEGMENT_CELL = 16;
const CLEAR_EPS = 0.002;
const TRUNK_CELL = 2;

/** Minimum centre-to-centre gap between tree trunks in units (slightly over 0.5 m for Float32 safety). */
export const TRUNK_GAP = 0.52 / CITY_UNIT;

interface Segment {
  readonly a: Point2;
  readonly b: Point2;
  readonly half: number;
  readonly box: readonly [number, number, number, number];
}
type Query = (x: number, z: number) => readonly Segment[];
const obstacles = new WeakMap<CityMap, Query>();

function obstacleGrid(map: CityMap): Query {
  let query = obstacles.get(map);
  if (query) return query;
  const list: Segment[] = [];
  const add = (a: Point2, b: Point2, half: number): void => {
    list.push({ a, b, half, box: [Math.min(a[0], b[0]) - half, Math.max(a[0], b[0]) + half, Math.min(a[1], b[1]) - half, Math.max(a[1], b[1]) + half] });
  };
  for (const way of map.ways ?? []) {
    if (way.flags & (WAY_BRIDGE | WAY_TUNNEL) || !DRIVABLE_WAYS.has(way.kind)) continue;
    const half = wayHalfWidth(way) + CLEAR_EPS;
    for (let i = 0; i + 1 < way.points.length; i++) add(way.points[i]!, way.points[i + 1]!, half);
  }
  for (const rail of map.rails ?? []) {
    if (rail.flags & WAY_TUNNEL) continue;
    const half = Math.max(1.2, RAIL_HALF_M[rail.kind] ?? 1.2) / CITY_UNIT + CLEAR_EPS;
    for (let i = 0; i + 1 < rail.points.length; i++) add(rail.points[i]!, rail.points[i + 1]!, half);
  }
  query = boxCells(list, (segment) => segment.box, SEGMENT_CELL);
  obstacles.set(map, query);
  return query;
}

/** How far a point lies from the nearest wall within `reach`, in units; 0 inside a house or a shed. A `height` leaves out
 *  what a crown of that height stands over. */
export function clearOfWalls(map: CityMap, x: number, z: number, reach = 0.2, height = 0): number {
  return wallClearance(map)(x, z, reach, height);
}

/** Resolve the current houses and yards once per planting pass. */
export function wallClearance(map: CityMap) {
  const houses = housesOf(map), yards = yardsOf(map);
  return (x: number, z: number, reach = 0.2, height = 0): number => {
    let clear = reach;
    const rings = [
      ...map.buildingsNear(x, z, reach).flatMap((b) => b.hidden || houses[b.index]!.top < height ? [] : [houses[b.index]!.rings]),
      ...(yards?.shedsNear(x, z, reach) ?? []).filter((shed) => shed.height >= height).map((shed) => [shed.ring]),
    ];
    for (const house of rings) {
      if (inFootprint([x, z], house)) return 0;
      for (const ring of house) ring.forEach((a, i) => { clear = Math.min(clear, projectOnSegment([x, z], a, ring[(i + 1) % ring.length]!).distance); });
    }
    return clear;
  };
}

/** Whether a point stays off water, drivable streets and rail tracks, including at Float32 instance precision. */
export function clearOfObstacles(map: CityMap, x: number, z: number): boolean {
  const fx = Math.fround(x), fz = Math.fround(z);
  if (map.water?.length && (onWater(map, x, z) || onWater(map, fx, fz))) return false;
  for (const seg of obstacleGrid(map)(fx, fz)) {
    const [l, r, n, f] = seg.box;
    if (fx < l || fx > r || fz < n || fz > f) continue;
    if (projectOnSegment([fx, fz], seg.a, seg.b).distance < seg.half) return false;
  }
  return true;
}

const trunkKey = (ix: number, iz: number): number => (ix + 32768) * 65536 + (iz + 32768);

/** Spatial hash of placed tree trunks for fast 0.5 m overlap checks. */
export class TrunkGrid {
  private readonly cells = new Map<number, number[]>();

  add(x: number, z: number): void {
    const fx = Math.fround(x), fz = Math.fround(z);
    const key = trunkKey(Math.floor(fx / TRUNK_CELL), Math.floor(fz / TRUNK_CELL));
    const list = this.cells.get(key);
    if (list) list.push(fx, fz);
    else this.cells.set(key, [fx, fz]);
  }

  near(x: number, z: number, gap = TRUNK_GAP): boolean {
    const fx = Math.fround(x), fz = Math.fround(z), g2 = gap * gap;
    const ix = Math.floor(fx / TRUNK_CELL), iz = Math.floor(fz / TRUNK_CELL);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const list = this.cells.get(trunkKey(ix + dx, iz + dz));
      if (!list) continue;
      for (let i = 0; i < list.length; i += 2) {
        const ox = list[i]! - fx, oz = list[i + 1]! - fz;
        if (ox * ox + oz * oz < g2) return true;
      }
    }
    return false;
  }
}
