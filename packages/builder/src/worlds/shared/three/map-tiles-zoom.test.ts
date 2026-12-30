import { expect, it } from "vitest";
import type { AxisView } from "../layout/index.ts";
import { MapTiles, type TileLevel, type TileSource } from "./map-tiles.ts";

function level(name: string, size: number, from: number, log: string[], vertices = 10, extra: Partial<TileLevel> = {},
  clock?: { now: number; cost: number }): TileLevel {
  return {
    size, from, floor: 0, ceiling: 1, ...extra,
    box: (column, row) => [column * size, column * size + size, row * size, row * size + size],
    build(column, row) {
      log.push(name + ":" + column + "," + row);
      if (clock) clock.now += clock.cost;
      return { flats: new Float32Array(vertices * 6).fill(column + row) };
    },
  };
}

const square = (levels: TileLevel[]): TileSource => ({ left: 0, near: 0, width: 100, depth: 100, levels });

const plan = (scale: number, cx: number, cz: number, w = 200, h = 200): AxisView => ({
  right: [1, 0, 0], down: [0, 0, 1], front: [0, 1, 0], scale, ox: w / 2 - cx * scale, oy: h / 2 - cz * scale, w, h,
});

it("keeps coarse ground and stand-in blocks on idle in automatic mode while evicting idle fine tiles", () => {
  const built: string[] = [];
  const source = square([
    level("ground", 20, 0, built),
    level("block", 20, 0, built, 10, { until: 4 }),
    level("house", 10, 4, built, 10, { standIn: 1 }),
  ]);
  const tiles = new MapTiles(source, { slice: 1e9, idle: 30 }), west = plan(10, 15, 55), east = plan(10, 85, 55);
  for (let i = 0; i < 6; i++) tiles.frame(west, 1e9, undefined, true, 1e6, true);
  for (let i = 0; i < 90; i++) tiles.frame(east, 1e9, undefined, true, 1e6, true);
  const kept = tiles.clear();
  expect(kept.some(t => t.level === 0 && t.column === 0)).toBe(true);
  expect(kept.some(t => t.level === 1 && t.column === 0)).toBe(true);
  expect(kept.filter(t => t.level === 2).every(t => t.column >= 6)).toBe(true);
});

it("interleaves nearest ground and block tiles before distant horizon ground tiles", () => {
  const built: string[] = [], clock = { now: 0, cost: 5 };
  const source = square([
    level("ground", 20, 0, built, 10, {}, clock),
    level("block", 20, 0, built, 10, { until: 4 }, clock),
    level("house", 10, 4, built, 10, { standIn: 1 }, clock),
  ]);
  const tiles = new MapTiles(source, { slice: 11, now: () => clock.now });
  tiles.frame(plan(2, 50, 50), 11, undefined, true, 1e6, false);
  expect(built.slice(0, 2)).toEqual(["ground:2,2", "block:2,2"]);
});

it("warms coarse ground and block tiles at the flight destination ahead of arrival", () => {
  const built: string[] = [];
  const source = square([
    level("ground", 20, 0, built),
    level("block", 20, 0, built, 10, { until: 4 }),
    level("house", 10, 4, built, 10, { standIn: 1 }),
  ]);
  const tiles = new MapTiles(source, { slice: 1e9 });
  const west = plan(2, 15, 55), eastStreet = plan(10, 85, 55);
  for (let i = 0; i < 4; i++) tiles.frame(west, 1e9, undefined, true, 1e6, true);
  built.length = 0;
  tiles.frame({ ...west, headingTo: eastStreet }, 1e9, undefined, true, 1e6, true);
  expect(built).toContain("ground:4,2");
  expect(built).toContain("block:4,2");
});

it("evicts idle fine tiles in automatic mode after 12 seconds even with few frames while keeping coarse coverage", () => {
  let clock = 0;
  const built: string[] = [];
  const source = square([
    level("ground", 20, 0, built),
    level("block", 20, 0, built, 10, { until: 4 }),
    level("house", 10, 4, built, 10, { standIn: 1 }),
  ]);
  const tiles = new MapTiles(source, { slice: 1e9, idle: 300, now: () => clock });
  const street = plan(10, 50, 50), city = plan(2, 50, 50);
  for (let i = 0; i < 4; i++) { clock += 16; tiles.frame(street, 1e9, undefined, true, 1e6, true); }
  clock += 100;
  tiles.frame(city, 1e9, undefined, false, 1e6, true);
  const before = tiles.stats().resident;
  clock += 13_000;
  const after = tiles.frame(city, 1e9, undefined, false, 1e6, true);
  expect(after.released.some(t => t.level === 2)).toBe(true);
  expect(after.released.every(t => t.level === 2)).toBe(true);
  expect(tiles.stats().resident).toBeLessThan(before);
  expect(tiles.clear().some(t => t.level === 2)).toBe(false);
});
