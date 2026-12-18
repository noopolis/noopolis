import { roofInk, RoofCover } from "./roof-cover-chunks.ts";
import { expect, it } from "vitest";
import type { AxisView } from "../layout/index.ts";
import type { WorkSteps } from "../../core/index.ts";
import { MapTile, MapTiles, type TileData } from "./map-tiles.ts";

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

it("merges the far roofs into the wall stream without losing a cutaway boundary", () => {
  const flats = new Float32Array(36).fill(1), facades = new Float32Array(120).fill(2);
  const tile = new MapTile(1, 0, 0, { block: true, flats, facades,
    spans: new Map([[42, [0, 3, 0, 6]], [99, [3, 6, 6, 12]]]) });
  expect(tile.mergedBlock).toBe(true);
  expect(tile.flats).toBe(0);
  expect(tile.facades).toBe(18);
  expect(tile.spans?.get(42)).toEqual([0, 0, 0, 9]);
  expect(tile.spans?.get(99)).toEqual([0, 0, 9, 18]);
  const stream = tile.take()!.facades!;
  expect(stream.slice(90, 100)).toEqual(Float32Array.of(1, 1, 1, 1, 1, 1, 0, 0, 0, -1));
  expect(stream.slice(120)).toEqual(facades.slice(60));
});

it("bakes the roof paint without the material, bearing or slope bits", () => {
  const paint = [.25, .75, .125] as const;
  const flats = new Float32Array(18);
  for (let i = 0; i < 3; i++) flats.set(roofInk(paint, { cover: RoofCover.slate, gx: -2, gz: 3 }), i * 6 + 3);
  const tile = new MapTile(1, 0, 0, { block: true, flats, facades: new Float32Array(30) });
  const result = tile.take()!.facades!;
  for (let i = 0; i < 3; i++) expect([...result.slice(10 * i + 3, 10 * i + 6)]).toEqual(paint);
});

it("keeps a pinned block's two original streams while it stands in for missing houses", () => {
  const box = () => [0, 10, 0, 10] as const;
  const flats = new Float32Array(18), facades = new Float32Array(30);
  const level = { size: 10, from: 0, floor: 0, ceiling: 1, box, build: () => ({ block: true, flats, facades }) };
  const tiles = new MapTiles({
    left: 0, near: 0, width: 10, depth: 10,
    levels: [{ ...level, until: 1.5 }, { ...level, from: 1.5, standIn: 0, pending: () => true }],
  });
  const overview = { ...view, scale: 1 };
  tiles.frame(overview);
  const merged = tiles.frame(overview).tiles[0]!;
  expect(merged.mergedBlock).toBe(true);
  expect(merged.take()!.facades).toHaveLength(60);
  const fallback = tiles.frame({ ...view, scale: 5 }).tiles[0]!;
  expect(fallback.mergedBlock).toBe(false);
  expect(fallback.take()).toMatchObject({ flats, facades });
  expect(tiles.frame(overview).tiles[0]).toBe(merged);
  expect(tiles.frame({ ...overview, front: [0, .1, .995] }).tiles[0]).toBe(fallback);
  expect(tiles.clear()).toEqual(expect.arrayContaining([merged, fallback]));
});
