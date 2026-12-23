// The house fronts along a street line and where the facade shader draws their doors, so steps stand at a door.
import { unpackFacade } from "../src/worlds/shared/three/facade-shader.ts";
import type { TileSource } from "../src/worlds/shared/three/index.ts";
import type { Stretch } from "./city-map-bake-street-stretches.ts";

/** One piece of front wall: from s0 to s1 along the line and t0 to t1 across it, with its doors, all in metres. */
export interface FrontWall { readonly s0: number; readonly s1: number; readonly t0: number; readonly t1: number; readonly doors: readonly number[] }
type Place = readonly [x: number, z: number];
/** A ground-floor wall on the map with the middle of each of its doors. */
export interface HouseWall { readonly a: Place; readonly b: Place; readonly doors: readonly Place[] }

// The shader's rand() and its share of ground-floor bays that are doors (style 1).
const DOOR_SHARE = 0.28, DOOR_SALT = 91, BACK_M = -13;
export function facadeRand(a: number, b: number, c: number): number {
  let h = (Math.imul(a, 747796405) + Math.imul(b + 64, 2891336453) + Math.imul(c + 16, 277803737)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 2246822519) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 3266489917) >>> 0;
  return ((h ^ (h >>> 16)) & 65535) / 65535;
}

/** All ground-floor walls near the places `wanted` accepts. */
export function houseWalls(tiles: TileSource, wanted: (x: number, z: number) => boolean): HouseWall[] {
  const houses = tiles.levels[2]!, found = new Map<string, HouseWall>();
  for (let column = 0; column < Math.ceil(tiles.width / houses.size); column++) for (let row = 0; row < Math.ceil(tiles.depth / houses.size); row++) {
    if (!houses.box(column, row)) continue;
    const walls = houses.build(column, row).facades ?? new Float32Array();
    for (let i = 0; i + 29 < walls.length; i += 30) {
      const corners = [0, 10, 20].map((o) => ({ p: [walls[i + o]!, walls[i + o + 2]!] as Place, a: walls[i + o + 6]!, up: walls[i + o + 7]! })).sort((a, b) => a.a - b.a);
      const from = corners[0]!, to = corners[2]!;
      if (to.a - from.a < 0.5 || Math.min(...corners.map((c) => c.up)) > 0.1 || !wanted(...from.p) && !wanted(...to.p)) continue;
      const { seed, style, red } = unpackFacade(walls[i + 9]!), doors: Place[] = [];
      if (style === 1 && !red) for (let bay = Math.max(0, Math.floor(from.a)); bay + 0.5 < to.a; bay++) if (bay + 0.5 > from.a && facadeRand(seed, bay, DOOR_SALT) < DOOR_SHARE) {
        const k = (bay + 0.5 - from.a) / (to.a - from.a);
        doors.push([from.p[0] + (to.p[0] - from.p[0]) * k, from.p[1] + (to.p[1] - from.p[1]) * k]);
      }
      found.set([...from.p, ...to.p].map((v) => v.toFixed(2)).sort().join("_"), { a: from.p, b: to.p, doors });
    }
  }
  return [...found.values()];
}

/** The walls that face the stretch from its left side, in the order of the line. */
export function frontDoors(walls: readonly HouseWall[], { along, longM, halfM }: Stretch): FrontWall[] {
  return walls.flatMap(({ a, b, doors }): FrontWall[] => {
    const [p, q] = [along(...a), along(...b)].sort((m, n) => m[0] - n[0]) as [[number, number], [number, number]];
    if (q[0] < 0 || p[0] > longM || Math.min(p[1], q[1]) < BACK_M || Math.max(p[1], q[1]) > -halfM - 0.4 || Math.abs(q[1] - p[1]) > (q[0] - p[0]) * 0.4) return [];
    return [{ s0: p[0], s1: q[0], t0: p[1], t1: q[1], doors: doors.map((d) => along(...d)[0]) }];
  }).sort((a, b) => a.s0 - b.s0);
}
