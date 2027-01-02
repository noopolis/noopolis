import { describe, expect, it, vi } from "vitest";
import type { CityOverview } from "../layout/city-overview-format.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import type { Backdrop, TileLevel } from "../../../shared/three/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import * as city from "./city-backdrop.ts";
import { LAYERS } from "./city-ground-layers.ts";
import { cutLine, overviewLevel } from "./city-overview-tiles.ts";
import { pagedBackdrop, PAGES_FROM } from "./city-paged-backdrop.ts";

const square = (x: number, z: number, edge: number): Point2[] => [[x, z], [x + edge, z], [x + edge, z + edge], [x, z + edge]];
const mass = (x: number, z: number, top: number) => ({ ring: square(x, z, 20), top, box: [x, x + 20, z, z + 20] as [number, number, number, number] });

// Two pages side by side, 384 units each, from the origin.
const overview: CityOverview = {
  attribution: "test", outline: square(0, 0, 768).map(([x, z]): Point2 => [x, z / 2]), bounds: [0, 768, 0, 384],
  grid: { left: 0, near: 0, size: 384, columns: 2, rows: 1 }, pages: new Map([["0-0", 1000], ["1-0", 1000]]),
  blocks: [mass(10, 10, 6), mass(400, 10, 8)], towers: [mass(500, 100, 40)],
  water: [square(100, 100, 30)], green: [square(600, 200, 50)],
  roads: [{ width: 8, points: [[10, 50], [700, 50]] }], rails: [{ kind: 0, points: [[10, 300], [300, 300]] }],
};

describe("overview tiles", () => {
  it("cuts a line at the tiles' edges, each piece in one tile", () => {
    expect(cutLine([[10, 10], [100, 10], [500, 10], [900, 10]], 0, 0, 384)).toEqual([
      [[10, 10], [100, 10], [384, 10]], [[384, 10], [500, 10], [768, 10]], [[768, 10], [900, 10]],
    ]);
    expect(cutLine([[0, 0], [768, 384]], 0, 0, 384)).toEqual([[[0, 0], [384, 192]], [[384, 192], [768, 384]]]);
    expect(cutLine([[1, 1]], 0, 0, 384)).toEqual([]);
  });

  it("draws each page's land, masses and lines in the tile of the page holding them", () => {
    const level = overviewLevel(overview, "buenos-aires", PAGES_FROM);
    expect(level.size).toBe(384);
    expect(level.ceiling).toBeGreaterThan(40);
    // The page's square, the avenue's piece in it overhanging only by half its width.
    expect(level.box(0, 0)).toEqual([0, 388, 0, 384]);
    const [left, right] = [level.build(0, 0), level.build(1, 0)];
    // One mass in the first page, a mass and a tower in the second: walls in facade vertices.
    expect(left.facades!.length).toBeGreaterThan(0);
    expect(right.facades!.length).toBeGreaterThan(left.facades!.length);
    // The ground of each holds its land, and the first its water, its piece of the avenue and the rail.
    expect(left.ground!.length).toBeGreaterThan(right.ground!.length / 4);
    expect(left.layers!.length).toBe(LAYERS + 1);
  });
});

describe("paged backdrop", () => {
  // A backdrop over the working page 0-0 whose four levels log what they build.
  function inner(log: string[]): Backdrop {
    const level = (size: number, from: number): TileLevel => ({
      size, from, floor: 0, ceiling: 1, box: (c, r) => [c * size, (c + 1) * size, r * size, (r + 1) * size],
      build: (c, r) => { log.push(size + ":" + c + "," + r); return { flats: new Float32Array(6), spans: new Map([[1, [0, 1, 0, 0] as const]]) }; },
    });
    return { tiles: { left: 0, near: 0, width: 384, depth: 384, levels: [level(192, 0), level(192, 0), level(96, 1.5), level(48, 6)] },
      reach: 500, land: new Float32Array(0), buildingsOf: () => [] };
  }
  const map = { bounds: [0, 384, 0, 384] } as unknown as CityMap;

  it("indexes a waiting page one step at a time even when the frame has no time left", async () => {
    const page = inner([]);
    let steps = 0;
    const build = vi.spyOn(city, "cityBackdrop").mockReturnValue({ ...page, tiles: { ...page.tiles, prepare: () => ++steps === 3 } });
    try {
      const { tiles } = pagedBackdrop(inner([]), map, { city: "buenos-aires", overview, working: ["0-0"], loadPage: async () => map });
      const waiting = () => tiles.levels[2]!.pending!(5, 0);
      expect(waiting()).toBe(true);
      tiles.step!(0);
      await Promise.resolve();
      await Promise.resolve();
      for (let i = 1; i <= 3; i++) {
        tiles.step!(0);
        expect(steps).toBe(i);
        expect(waiting()).toBe(i < 3);
      }
    } finally { build.mockRestore(); }
  });

  it("draws the working page through its own backdrop and loads another page only when a tile of it is wanted", async () => {
    const log: string[] = [], asked: string[] = [];
    const backdrop = pagedBackdrop(inner(log), map, { city: "buenos-aires", overview, working: ["0-0"], loadPage: (key) => { asked.push(key); return Promise.resolve(undefined); } });
    const { levels } = backdrop.tiles;
    // Four page levels, the overview, the working map's own ground and blocks from afar, then the overview as stand-in.
    expect(levels.length).toBe(8);
    expect(levels[0]!.standIn).toBe(7);
    expect(levels[7]!.box(0, 0)).not.toBeNull();
    expect(backdrop.extent).toEqual([0, 768, 0, 384]);
    expect(levels[4]!.box(0, 0)).toBeNull();
    expect(levels[4]!.box(1, 0)).not.toBeNull();
    expect(levels[5]!.box(1, 0)).toEqual([192, 384, 0, 192]);
    expect(levels[5]!.box(2, 0)).toBeNull();
    expect(levels[0]!.pending!(1, 0)).toBe(false);
    levels[0]!.build(1, 1);
    expect(log).toEqual(["192:1,1"]);
    // The second page's tiles are pending until it comes in; here it never does, so it stops being asked for.
    expect(levels[2]!.pending!(5, 0)).toBe(true);
    backdrop.tiles.step!(Infinity);
    expect(asked).toEqual(["1-0"]);
    await Promise.resolve();
    await Promise.resolve();
    expect(levels[2]!.pending!(5, 0)).toBe(false);
    expect(levels[2]!.build(5, 0).flats.length).toBe(0);
  });
});
