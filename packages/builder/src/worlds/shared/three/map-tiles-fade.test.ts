import { describe, expect, it } from "vitest";
import type { AxisView } from "../layout/index.ts";
import { FADE_STEPS } from "./map-tiles-fade.ts";
import { MapTiles, type MapTile, type TileLevel, type TileSource } from "./map-tiles.ts";

const level = (size: number, from: number, extra: Partial<TileLevel> = {}): TileLevel => ({
  size, from, floor: 0, ceiling: 1, ...extra,
  box: (column, row) => [column * size, column * size + size, row * size, row * size + size],
  build: () => ({ flats: new Float32Array(60) }),
});
const square = (levels: TileLevel[]): TileSource => ({ left: 0, near: 0, width: 100, depth: 100, levels });
const plan = (scale: number, cx: number, cz: number, w = 200, h = 200): AxisView => ({
  right: [1, 0, 0], down: [0, 0, 1], front: [0, 1, 0], scale, ox: w / 2 - cx * scale, oy: h / 2 - cz * scale, w, h,
});
// Ground at every zoom, blocks up to 4 pixels a unit, houses (standing in with blocks) from 4.
const city = (): TileSource => square([level(50, 0), level(20, 0, { until: 4 }), level(10, 4, { standIn: 1 })]);
// A 4 by 4 pixel block's pixels a lodFade share keeps (shader-chunks.ts lodHidden).
const ORDER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const kept = (fade: number | undefined): Set<number> => new Set(ORDER.flatMap((order, pixel) => {
  const d = (order + .5) / FADE_STEPS, keep = fade === undefined || fade >= 1 || (fade >= 0 ? d < fade : d >= 1 + fade);
  return keep ? [pixel] : [];
}));

function settle(tiles: MapTiles, view: AxisView, clock: { now: number }): void {
  for (let i = 0; i < 200 && (i < 2 || tiles.pending); i++) { clock.now += 16; tiles.frame(view); }
}

describe("MapTiles crossfade", () => {
  it("trades a coarse level for a finer one over the fade, the two never drawing the same pixel nor leaving one empty", () => {
    const clock = { now: 0 }, tiles = new MapTiles(city(), { slice: 1e9, fade: 250, now: () => clock.now });
    settle(tiles, plan(5, 50, 50), clock);
    settle(tiles, plan(3, 50, 50), clock);
    let frames = 0, both = 0;
    const view = plan(5, 50, 50);
    for (; frames < 40; frames++) {
      clock.now += 16;
      const frame = tiles.frame(view), houses = frame.tiles.filter((t) => t.level === 2), blocks = frame.tiles.filter((t) => t.level === 1);
      if (!blocks.length) break;
      both++;
      // Every block's pixels and the pixels of each house over it make up the whole 4 by 4 block, once.
      for (const block of blocks) for (const house of houses.filter((h) => Math.floor(h.column / 2) === block.column && Math.floor(h.row / 2) === block.row)) {
        const a = kept(frame.fades?.get(block)), b = kept(frame.fades?.get(house));
        expect([...a].filter((p) => b.has(p))).toEqual([]);
        expect(a.size + b.size).toBe(FADE_STEPS);
      }
    }
    expect(both).toBeGreaterThan(10);
    expect(frames).toBeLessThan(20);
    expect(tiles.frame(view).fades?.size ?? 0).toBe(0);
  });

  it("shows a tile that only comes into view, and the first map, at once", () => {
    const clock = { now: 0 }, tiles = new MapTiles(city(), { slice: 1e9, fade: 250, now: () => clock.now });
    clock.now += 16;
    tiles.frame(plan(2, 30, 30));
    clock.now += 16;
    expect(tiles.frame(plan(2, 30, 30)).fades?.size).toBe(0);
    settle(tiles, plan(2, 30, 30), clock);
    const before = new Set<MapTile>(tiles.frame(plan(2, 30, 30)).tiles);
    clock.now += 16;
    const panned = tiles.frame(plan(2, 70, 70));
    for (const tile of panned.tiles) if (!before.has(tile)) expect(panned.fades?.has(tile)).toBe(false);
  });

  it("limits the first detail change after a stalled frame to two dither steps", () => {
    const clock = { now: 0 }, tiles = new MapTiles(city(), { slice: 1e9, fade: 250, now: () => clock.now });
    settle(tiles, plan(5, 50, 50), clock);
    settle(tiles, plan(3, 50, 50), clock);
    clock.now += 105;
    const frame = tiles.frame(plan(5, 50, 50));
    const house = frame.tiles.find(tile => tile.level === 2)!;
    expect(kept(frame.fades?.get(house)).size).toBe(2);
    settle(tiles, plan(5, 50, 50), clock);
    expect(tiles.pending).toBe(0);
  });

  it("swaps at once without a fade", () => {
    const clock = { now: 0 }, tiles = new MapTiles(city(), { slice: 1e9, now: () => clock.now });
    settle(tiles, plan(5, 50, 50), clock);
    settle(tiles, plan(3, 50, 50), clock);
    const frame = tiles.frame(plan(5, 50, 50));
    expect(frame.tiles.some((t) => t.level === 1)).toBe(false);
    expect(frame.fades).toBeUndefined();
  });
});
