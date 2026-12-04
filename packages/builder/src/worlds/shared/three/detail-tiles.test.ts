import { describe, expect, it } from "vitest";
import type { AxisView } from "../layout/scene-camera.ts";
import { DetailTiles, type DetailSource } from "./detail-tiles.ts";

// A 10 by 10 grid of 10-unit tiles from the origin, each `size` vertices, counting its builds.
function source(size = 100, cost = 0, clock?: { now: number }): DetailSource & { builds: string[] } {
  const builds: string[] = [];
  return {
    builds, from: 4, columns: 10, rows: 10, floor: 0, ceiling: 1,
    box: (column, row) => [column * 10, column * 10 + 10, row * 10, row * 10 + 10],
    build(column, row) {
      builds.push(column + "," + row);
      if (clock) clock.now += cost;
      return new Float32Array(size * 6).fill(column + row);
    },
  };
}

// Looking straight down: x to the right, z down the screen, `scale` pixels per unit, the point (cx, cz) in the middle.
const plan = (scale: number, cx: number, cz: number, w = 200, h = 200): AxisView => ({
  right: [1, 0, 0], down: [0, 0, 1], front: [0, 1, 0], scale, ox: w / 2 - cx * scale, oy: h / 2 - cz * scale, w, h,
});

describe("DetailTiles", () => {
  it("draws nothing zoomed out", () => {
    const tiles = new DetailTiles(source());
    expect(tiles.frame(plan(2, 50, 50))).toEqual({ tiles: [], released: [] });
    expect(tiles.stats().resident).toBe(0);
  });

  it("builds the tiles in view nearest the middle first, a time slice a frame, until all are in", () => {
    const clock = { now: 0 }, built = source(100, 5, clock);
    const tiles = new DetailTiles(built, { slice: 12, now: () => clock.now });
    // 200 pixels at 10 per unit: 20 units across, the tiles around (55, 55): four whole and their edges.
    const view = plan(10, 55, 55);
    const first = tiles.frame(view);
    expect(built.builds[0]).toBe("5,5");
    expect(first.tiles.length).toBe(3);
    expect(tiles.pending).toBeGreaterThan(0);
    let frames = 1;
    while (tiles.pending && frames < 20) {
      tiles.frame(view);
      frames++;
    }
    expect(tiles.pending).toBe(0);
    const all = tiles.frame(view);
    expect(all.tiles.length).toBe(9);
    expect(new Set(built.builds).size).toBe(built.builds.length);
  });

  it("keeps the vertex budget by dropping the tiles drawn longest ago, never one in view, and hands them back", () => {
    const tiles = new DetailTiles(source(100), { budget: 1000, slice: 1e9 });
    const west = plan(10, 15, 55), east = plan(10, 85, 55);
    const seen = tiles.frame(west).tiles;
    expect(seen.length).toBe(9);
    const after = tiles.frame(east);
    expect(after.tiles.length).toBe(9);
    expect(tiles.stats().vertices).toBeLessThanOrEqual(1000);
    expect(after.released.length).toBe(8);
    for (const array of after.released) expect(seen).toContain(array);
    expect(after.tiles.some((array) => after.released.includes(array))).toBe(false);
  });

  it("stops building once the tiles in view fill the budget, and reports nothing pending", () => {
    const tiles = new DetailTiles(source(400), { budget: 1000, slice: 1e9 });
    const draw = tiles.frame(plan(10, 55, 55));
    expect(draw.tiles.length).toBe(3);
    expect(tiles.pending).toBe(0);
  });

  it("gives back every array on clear", () => {
    const tiles = new DetailTiles(source(10), { slice: 1e9 });
    const drawn = tiles.frame(plan(10, 55, 55)).tiles;
    expect(tiles.clear()).toEqual(expect.arrayContaining([...drawn]));
    expect(tiles.stats()).toMatchObject({ resident: 0, vertices: 0 });
  });
});
