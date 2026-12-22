// The house fronts along a street line and where the facade shader draws their doors, so steps stand at a door.
import { unpackFacade } from "../src/worlds/shared/three/facade-shader.ts";
import type { TileSource } from "../src/worlds/shared/three/index.ts";

/** One piece of front wall: from s0 to s1 along the line and t0 to t1 across it, with its doors, all in metres. */
export interface FrontWall { readonly s0: number; readonly s1: number; readonly t0: number; readonly t1: number; readonly doors: readonly number[] }

// The shader's rand() and its share of ground-floor bays that are doors (style 1).
const DOOR_SHARE = 0.28, DOOR_SALT = 91;
export function facadeRand(a: number, b: number, c: number): number {
  let h = (Math.imul(a, 747796405) + Math.imul(b + 64, 2891336453) + Math.imul(c + 16, 277803737)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 2246822519) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 3266489917) >>> 0;
  return ((h ^ (h >>> 16)) & 65535) / 65535;
}

export function frontDoors(tiles: TileSource, along: (x: number, z: number) => readonly [s: number, t: number], long: number): FrontWall[] {
  const houses = tiles.levels[2]!, found = new Map<string, FrontWall>();
  for (let column = 0; column < Math.ceil(tiles.width / houses.size); column++) for (let row = 0; row < Math.ceil(tiles.depth / houses.size); row++) {
    const box = houses.box(column, row);
    const [ms, mt] = along(tiles.left + (column + 0.5) * houses.size, tiles.near + (row + 0.5) * houses.size), reach = houses.size * 2.4;
    if (!box || ms < -reach || ms > long + reach || Math.abs(mt) > reach) continue;
    const walls = houses.build(column, row).facades ?? new Float32Array();
    for (let i = 0; i + 29 < walls.length; i += 30) {
      const corners = [0, 10, 20].map((o) => ({ p: along(walls[i + o]!, walls[i + o + 2]!), a: walls[i + o + 6]!, up: walls[i + o + 7]! })).sort((a, b) => a.a - b.a);
      const from = corners[0]!, to = corners[2]!, { seed, style, red } = unpackFacade(walls[i + 9]!);
      if (to.a - from.a < 0.5 || Math.min(...corners.map((c) => c.up)) > 0.1 || Math.abs(to.p[1] - from.p[1]) > Math.abs(to.p[0] - from.p[0]) * 0.4) continue;
      if (from.p[1] < -9 || from.p[1] > -3) continue;
      const doors: number[] = [];
      if (style === 1 && !red) for (let bay = Math.max(0, Math.floor(from.a)); bay + 0.5 < to.a; bay++)
        if (bay + 0.5 > from.a && facadeRand(seed, bay, DOOR_SALT) < DOOR_SHARE) doors.push(from.p[0] + (to.p[0] - from.p[0]) * (bay + 0.5 - from.a) / (to.a - from.a));
      const [a, b] = from.p[0] < to.p[0] ? [from.p, to.p] : [to.p, from.p];
      if (b[0] > 0 && a[0] < long) found.set(`${a[0].toFixed(1)}_${b[0].toFixed(1)}`, { s0: a[0], s1: b[0], t0: a[1], t1: b[1], doors });
    }
  }
  return [...found.values()].sort((a, b) => a.s0 - b.s0);
}
