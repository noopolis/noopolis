import { expect, it } from "vitest";
import type { AxisView } from "../layout/index.ts";
import type { WorkSteps } from "../../core/index.ts";
import { MapTiles, type TileData } from "./map-tiles.ts";

const view: AxisView = { right: [1, 0, 0], down: [0, 0, 1], front: [0, 1, 0], scale: 2, ox: 100 - 5 * 2, oy: 100 - 5 * 2, w: 200, h: 200 };

it("builds a tile in steps over several frames, spending no frame more than its slice and one step", () => {
  let clock = 0, steps = 0;
  const STEP = 3, SLICE = 4;
  function* stepped(): WorkSteps<TileData> {
    for (let i = 0; i < 12; i++) { clock += STEP; steps++; yield; }
    return { flats: new Float32Array(60) };
  }
  const tiles = new MapTiles({
    left: 0, near: 0, width: 10, depth: 10,
    levels: [{ size: 10, from: 0, floor: 0, ceiling: 1, box: () => [0, 10, 0, 10], build: () => { throw new Error("built at once"); }, buildInSteps: stepped }],
  }, { slice: SLICE, now: () => clock });
  const spent: number[] = [];
  let drawn = 0;
  for (let frame = 0; frame < 40 && !drawn; frame++) {
    const before = clock;
    drawn = tiles.frame(view).tiles.length;
    spent.push(clock - before);
  }
  expect(drawn).toBe(1);
  expect(steps).toBe(12);
  expect(Math.max(...spent)).toBeLessThanOrEqual(SLICE + STEP);
  expect(spent.filter(Boolean).length).toBeGreaterThan(3);
});

it("finishes a partial tile in spare time and publishes it once at the next paint", () => {
  let steps = 0;
  function* buildInSteps(): WorkSteps<TileData> {
    for (let i = 0; i < 6; i++) { steps++; yield; }
    return { flats: new Float32Array(60) };
  }
  const tiles = new MapTiles({
    left: 0, near: 0, width: 10, depth: 10,
    levels: [{ size: 10, from: 0, floor: 0, ceiling: 1, box: () => [0, 10, 0, 10],
      build: () => { throw Error("built twice"); }, buildInSteps }],
  }, { slice: 1, now: () => steps });
  tiles.frame(view);
  expect(steps).toBe(2);
  tiles.resumeBuild(() => steps >= 4);
  expect(steps).toBe(4);
  tiles.resumeBuild(() => false);
  expect(tiles.stats().built).toBe(0);
  tiles.frame(view);
  expect(tiles.frame(view).tiles[0]?.flats).toBe(10);
  expect(tiles.stats().built).toBe(1);
  expect(steps).toBe(6);
});
