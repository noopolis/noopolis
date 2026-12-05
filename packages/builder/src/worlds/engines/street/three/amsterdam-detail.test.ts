import { describe, expect, it } from "vitest";
import { amsterdamMap } from "../layout/amsterdam-map-data.ts";
import { GROUND_Y, TRACK_Y, WALK_Y } from "../layout/amsterdam-map-levels.ts";
import { MapTiles } from "../../../shared/three/map-tiles.ts";
import { amsterdamDetail, DETAIL_FROM } from "./amsterdam-detail.ts";
import { DetailIndex, TILE, tileGrid } from "./amsterdam-detail-index.ts";

// Most vertices one tile may hold: a fiftieth of the resident budget.
const TILE_BUDGET = 1_500_000 / 20;
const same = (a: Float32Array, b: Float32Array): boolean => a.length === b.length && a.every((n, i) => n === b[i]);

describe("amsterdamDetail", () => {
  const map = amsterdamMap(), index = new DetailIndex(map), detail = amsterdamDetail(() => index), grid = tileGrid(map.bounds);
  const tiles = Array.from({ length: grid.columns * grid.rows }, (_, key) => {
    const column = key % grid.columns, row = Math.floor(key / grid.columns);
    return { column, row, vertices: detail.build(column, row).flats };
  });
  const tileAt = (x: number, z: number): Float32Array => {
    const [left, , near] = map.bounds, column = Math.floor((x - left) / TILE), row = Math.floor((z - near) / TILE);
    return tiles.find((tile) => tile.column === column && tile.row === row)!.vertices;
  };
  // The heights of a tile's vertices.
  const heights = (vertices: Float32Array): Set<number> => {
    const found = new Set<number>();
    for (let i = 1; i < vertices.length; i += 6) found.add(Math.round(vertices[i]! * 1e4) / 1e4);
    return found;
  };

  it("builds whole triangles of finite numbers, each tile within its budget", () => {
    let total = 0;
    for (const { vertices } of tiles) {
      expect(vertices.length % 18).toBe(0);
      expect(vertices.every(Number.isFinite)).toBe(true);
      expect(vertices.length / 6).toBeLessThanOrEqual(TILE_BUDGET);
      total += vertices.length / 6;
    }
    // Far more than the screen ever holds: why only the tiles near the camera are built.
    expect(total).toBeGreaterThan(1_500_000);
  });

  it("keeps every vertex inside the tile's culling box", () => {
    for (const { column, row, vertices } of tiles) {
      const box = detail.box(column, row);
      if (!box) {
        expect(vertices.length).toBe(0);
        continue;
      }
      const [l, r, n, f] = box;
      for (let i = 0; i < vertices.length; i += 6) {
        const x = vertices[i]!, y = vertices[i + 1]!, z = vertices[i + 2]!;
        if (x < l || x > r || z < n || z > f || y < detail.floor || y > detail.ceiling)
          throw new Error(`tile ${column},${row} draws (${x}, ${y}, ${z}) outside its box`);
      }
    }
  });

  it("draws the same tile the same way every time", () => {
    const again = amsterdamDetail(() => new DetailIndex(map));
    for (const { column, row, vertices } of tiles.filter((_, i) => i % 37 === 0)) expect(same(again.build(column, row).flats, vertices)).toBe(true);
  });

  it("lays the railway's rail heads where trains ride, on a bed over the ground, and the catenary over it", () => {
    // The yard west of Centraal Station.
    const levels = heights(tileAt(23, -387));
    expect(levels.has(Math.round(TRACK_Y * 1e4) / 1e4)).toBe(true);
    expect([...levels].some((y) => y > TRACK_Y + 2)).toBe(true);
    expect(Math.min(...levels)).toBeGreaterThanOrEqual(GROUND_Y);
  });

  it("lights the lanterns after dusk and stands the street furniture on the walking height", () => {
    // The Dam.
    const vertices = tileAt(3, 16);
    let lamps = 0;
    for (let i = 5; i < vertices.length; i += 6) if (vertices[i]! < 0) lamps++;
    expect(lamps).toBeGreaterThan(0);
    expect(heights(vertices).has(Math.round(WALK_Y * 1e4) / 1e4)).toBe(true);
  });

  it("draws nothing until the camera is zoomed in, then only the tiles in view", () => {
    const [left, right, near, far] = map.bounds;
    const cache = new MapTiles({ left, near, width: right - left, depth: far - near, levels: [detail] }, { slice: 1e9 });
    const view = (scale: number) => ({ right: [1, 0, 0] as const, down: [0, 0, 1] as const, front: [0, 1, 0] as const, scale,
      ox: 400, oy: 300, w: 800, h: 600 });
    cache.frame(view(DETAIL_FROM / 2));
    expect(cache.frame(view(DETAIL_FROM / 2)).tiles).toEqual([]);
    cache.frame(view(DETAIL_FROM * 4));
    expect(cache.frame(view(DETAIL_FROM * 4)).tiles.length).toBeGreaterThan(0);
    expect(cache.stats().resident).toBeLessThan(tiles.length / 10);
  });
});
