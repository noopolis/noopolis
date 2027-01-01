import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { cityMap, type CityMap } from "./city-map-data.ts";
import { distanceToRing, nearestOnRing, pointInRing } from "./city-map-plane.ts";
import { SidewalkObstacles } from "./city-map-sidewalk-obstacles.ts";
import { ELEVATED_CANOPY_BASE } from "./city-stop-clearance.ts";

let seed = 23;
const chance = (): number => (seed = seed * 16807 % 2147483647) / 2147483647;
/** Spots in, at and just outside the walls of houses all over a city, some of them exactly on a corner. */
const spots = (map: CityMap, count: number): [number, number][] => Array.from({ length: count }, (_, n) => {
  const ring = map.buildings[Math.floor(chance() * map.buildings.length)]!.rings[0] ?? [[0, 0]], i = Math.floor(chance() * ring.length);
  const a = ring[i]!, b = ring[(i + 1) % ring.length]!, t = chance(), off = n % 10 ? .6 : 0;
  return [a[0] + (b[0] - a[0]) * (off && t) + (chance() - .5) * off, a[1] + (b[1] - a[1]) * (off && t) + (chance() - .5) * off];
});
/** Whether a spot is in a house or its wall, asked of every house near it with a list and a point each time. */
const inHouse = (map: CityMap, x: number, z: number): boolean => map.buildingsNear(x, z, .5).some((b) => {
  const [outer, ...yards] = b.rings, ground = map.hasTerrain ? map.groundOffset(b.centre[0], b.centre[1]) : 0;
  return !b.outline && !b.hidden && b.base - ground < ELEVATED_CANOPY_BASE && !!outer && outer.length >= 3
    && (pointInRing([x, z], outer) && !yards.some((yard) => pointInRing([x, z], yard)) || map.hasTerrain && nearestOnRing([x, z], outer).distance < .16);
});

describe("walls in the way of walkers", () => {
  it.each(["rome", "pompeii", "amsterdam"])("answers in %s as a look at every house near a spot does", (city) => {
    const map = cityMap(city), obstacles = new SidewalkObstacles([], map), wrong: string[] = [];
    let walls = 0, open = 0;
    for (const [x, z] of spots(map, 20_000)) {
      const held = inHouse(map, x, z);
      if (held) walls++; else open++;
      if (obstacles.inBuilding(x, z) !== held) wrong.push(`${x}, ${z}`);
      for (const b of map.buildingsNear(x, z, .5)) for (const ring of b.rings) if (distanceToRing(x, z, ring) !== nearestOnRing([x, z], ring).distance) wrong.push(`${x}, ${z} to house ${b.index}`);
    }
    expect(wrong).toEqual([]);
    expect(Math.min(walls, open)).toBeGreaterThan(2000);
  });

  it("makes little for a spot it has been near", () => {
    setFlagsFromString("--expose-gc");
    const gc = runInNewContext("gc") as () => void, map = cityMap("rome"), obstacles = new SidewalkObstacles([], map), walked = spots(map, 2000);
    const walk = (): void => { for (const at of walked) obstacles.inBuilding(at[0], at[1]); };
    for (let i = 0; i < 30; i++) walk();
    const made = Array.from({ length: 5 }, () => {
      gc();
      const before = process.memoryUsage().heapUsed;
      walk();
      return process.memoryUsage().heapUsed - before;
    }).sort((a, b) => a - b)[2]!;
    expect(made / walked.length, "bytes for each spot").toBeLessThan(600);
  });
});
