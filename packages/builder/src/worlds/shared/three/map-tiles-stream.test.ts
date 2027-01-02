import { describe, expect, it } from "vitest";
import type { AxisView } from "../layout/index.ts";
import { MapTiles, type TileLevel } from "./map-tiles.ts";
import { viewFootprint } from "./map-tiles-view.ts";

const plan = (scale: number, cx: number, cz: number, w = 200, h = 200): AxisView => ({
  right: [1, 0, 0], down: [0, 0, 1], front: [0, 1, 0], scale, ox: w / 2 - cx * scale, oy: h / 2 - cz * scale, w, h,
});
const level = (size: number, from: number, log: string[], extra: Partial<TileLevel> = {}): TileLevel => ({
  size, from, floor: 0, ceiling: 1, ...extra,
  box: (column, row) => [column * size, column * size + size, row * size, row * size + size],
  build(column, row) {
    log.push(size + ":" + column + "," + row);
    return { flats: new Float32Array(60) };
  },
});

describe("MapTiles streaming", () => {
  it("finishes a waiting tile despite a spent slice and other parts of the map arriving", () => {
    let now = 0, generation = 0, starts = 0, steps = 0;
    const source = level(100, 0, [], {
      drawnFrom: () => "same ground",
      *buildInSteps() {
        starts++;
        for (let i = 0; i < 4; i++) { now++; steps++; yield; }
        return { flats: new Float32Array(60) };
      },
    });
    const tiles = new MapTiles({
      left: 0, near: 0, width: 100, depth: 100, levels: [source],
      generation: () => generation++, step() { now++; },
    }, { now: () => now });
    const view = plan(2, 50, 50);
    for (let frame = 0; frame < 10; frame++) tiles.frame(view, 0);
    expect({ starts, steps, pending: tiles.pending, resident: tiles.stats().resident }).toEqual({ starts: 1, steps: 4, pending: 0, resident: 1 });
  });

  it("discards a partial tile if its own drawing changes before completion", () => {
    let now = 0, generation = 1;
    const started: number[] = [], finished: number[] = [];
    const source = level(100, 0, [], {
      drawnFrom: () => generation,
      *buildInSteps() {
        const version = generation;
        started.push(version);
        now++; yield;
        finished.push(version);
        return { flats: new Float32Array(60) };
      },
    });
    const tiles = new MapTiles({ left: 0, near: 0, width: 100, depth: 100, levels: [source], generation: () => generation }, { now: () => now });
    const view = plan(2, 50, 50);
    tiles.frame(view, 0);
    generation++;
    for (let frame = 0; frame < 4; frame++) tiles.frame(view, 0);
    expect(started).toEqual([1, 2]);
    expect(finished).toEqual([2]);
    expect(tiles.pending).toBe(0);
  });

  it("keeps an idle completion across unrelated arrivals but not a replacement map", () => {
    let now = 0, generation = 0;
    const starts: number[] = [];
    const map = (version: number) => ({
      left: 0, near: 0, width: 100, depth: 100, generation: () => generation,
      levels: [level(100, 0, [], {
        drawnFrom: () => false,
        *buildInSteps() {
          starts.push(version);
          now++; yield;
          return { flats: new Float32Array(60) };
        },
      })],
    });
    const view = plan(2, 50, 50), tiles = new MapTiles(map(1), { now: () => now });
    tiles.frame(view, 0);
    tiles.resumeBuild(() => false);
    generation++;
    tiles.frame(view, 0);
    expect(tiles.stats().resident).toBe(1);
    tiles.refine(map(2));
    tiles.frame(view, 0);
    tiles.resumeBuild(() => false);
    tiles.refine(map(3));
    for (let frame = 0; frame < 4; frame++) tiles.frame(view, 0);
    expect(starts).toEqual([1, 2, 3]);
    expect(tiles.pending).toBe(0);
  });

  it("yields after expensive indexing while keeping coverage and making forward progress", () => {
    let now = 0;
    const log: string[] = [];
    const tiles = new MapTiles({
      left: 0, near: 0, width: 100, depth: 100,
      step() { now += 6; },
      levels: [level(100, 0, log, { until: 4 }), level(50, 4, log, { standIn: 0 })],
    }, { slice: 4, now: () => now });
    const view = plan(10, 25, 25);
    tiles.frame(view);
    expect(tiles.frame(view).tiles[0]?.level).toBe(0);
    expect(log).toEqual(["100:0,0"]);
    expect(tiles.pending).toBeGreaterThan(0);
    tiles.frame(view);
    expect(tiles.frame(view).tiles[0]?.level).toBe(1);
    expect(tiles.pending).toBe(0);
  });

  it("draws the stand-in, once, while its children are pending, and the children once they come in", () => {
    const log: string[] = [], loaded = new Set<string>();
    let generation = 0;
    const pending = (column: number, row: number): boolean => !loaded.has((column >> 1) + "," + (row >> 1));
    const tiles = new MapTiles({
      left: 0, near: 0, width: 100, depth: 100, generation: () => generation,
      levels: [level(10, 4, log, { standIn: 2, pending }), level(10, 4, log, { standIn: 2, pending }), level(20, 0, log, { until: 4 })],
    }, { slice: 1e9 });
    const view = plan(10, 55, 55);
    for (let frame = 0; frame < 5; frame++) tiles.frame(view);
    const drawn = tiles.frame(view).tiles;
    expect(drawn.every((tile) => tile.level === 2)).toBe(true);
    expect(new Set(drawn).size).toBe(drawn.length);
    expect(log.every((name) => name.startsWith("20:"))).toBe(true);
    expect(tiles.pending).toBeGreaterThan(0);
    for (let column = 0; column < 5; column++) for (let row = 0; row < 5; row++) loaded.add(column + "," + row);
    generation++;
    for (let frame = 0; frame < 5 && tiles.pending; frame++) tiles.frame(view);
    expect(tiles.pending).toBe(0);
    expect(tiles.frame(view).tiles.every((tile) => tile.level < 2)).toBe(true);
  });

  it("builds every stand-in in view past the vertex budget and draws them in place of the children it leaves unbuilt", () => {
    const log: string[] = [];
    const tiles = new MapTiles({ left: 0, near: 0, width: 100, depth: 100, levels: [level(10, 4, log, { standIn: 1 }), level(20, 0, log, { until: 4 })] },
      { slice: 1e9, budget: 1 });
    const view = plan(10, 55, 55);
    for (let frame = 0; frame < 3; frame++) tiles.frame(view);
    const drawn = tiles.frame(view).tiles, parents = log.filter((name) => name.startsWith("20:"));
    expect(parents.length).toBeGreaterThan(1);
    expect(log.some((name) => name.startsWith("10:"))).toBe(false);
    expect(drawn.map((tile) => tile.level)).toEqual(parents.map(() => 1));
  });

  it("asks a pending level without a stand-in for nothing and builds none of its tiles", () => {
    const log: string[] = [], tiles = new MapTiles({ left: 0, near: 0, width: 100, depth: 100, levels: [level(10, 0, log, { pending: () => true })] });
    expect(tiles.frame(plan(10, 55, 55)).tiles).toEqual([]);
    expect(log).toEqual([]);
    expect(tiles.pending).toBeGreaterThan(0);
  });

  it("runs the source's streaming step every frame within the slice", () => {
    const deadlines: number[] = [];
    const tiles = new MapTiles({ left: 0, near: 0, width: 10, depth: 10, levels: [], step: (deadline) => { deadlines.push(deadline); } },
      { slice: 6, now: () => 100 });
    tiles.frame(plan(1, 5, 5));
    tiles.frame(plan(1, 5, 5));
    expect(deadlines).toEqual([106, 106]);
  });

  it("tests only the tiles under the view on a large grid, finding the same ones", () => {
    const log: string[] = [], boxes: string[] = [];
    const big = level(1, 0, log);
    const tiles = new MapTiles({ left: 0, near: 0, width: 200, depth: 200, levels: [{ ...big, box: (c, r) => { boxes.push(c + "," + r); return big.box(c, r); } }] },
      { slice: 1e9 });
    // 200 pixels at 20 per unit: 10 units across round (100, 100).
    for (let frame = 0; frame < 3; frame++) tiles.frame(plan(20, 100, 100));
    expect(boxes.length).toBeLessThan(200);
    // The 10 tiles across and the two it touches at each edge, as a full scan finds.
    expect(tiles.frame(plan(20, 100, 100)).tiles.length).toBe(144);
  });
});

describe("viewFootprint", () => {
  it("is the ground a plan view sees", () => {
    expect(viewFootprint(plan(10, 50, 50), 0, 1)).toEqual([40, 60, 40, 60]);
  });

  it("holds every point a tilted view draws between the two heights", () => {
    const tilt = 0.6, view: AxisView = {
      right: [1, 0, 0], down: [0, -Math.cos(tilt), Math.sin(tilt)], front: [0, Math.sin(tilt), Math.cos(tilt)], scale: 4, ox: 100, oy: 80, w: 200, h: 160,
    };
    const [l, r, n, f] = viewFootprint(view, 0, 30)!;
    for (const [x, y, z] of [[-10, 0, 5], [20, 30, -40], [0, 12, 0]] as const) {
      const sx = view.ox + (x * view.right[0]! + y * view.right[1]! + z * view.right[2]!) * view.scale;
      const sy = view.oy + (x * view.down[0]! + y * view.down[1]! + z * view.down[2]!) * view.scale;
      if (sx < 0 || sx > view.w || sy < 0 || sy > view.h) continue;
      expect(x).toBeGreaterThanOrEqual(l);
      expect(x).toBeLessThanOrEqual(r);
      expect(z).toBeGreaterThanOrEqual(n);
      expect(z).toBeLessThanOrEqual(f);
    }
  });
});
