import { describe, expect, it } from "vitest";
import { eyeCamera, sceneCamera, type AxisView } from "../layout/index.ts";
import { MapTiles, type TileLevel, type TileSource } from "./map-tiles.ts";

// A level over a 100-unit square from the origin in tiles of `size`, each `vertices` vertices, logging its builds.
function level(name: string, size: number, from: number, log: string[], vertices = 100, extra: Partial<TileLevel> = {},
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
const square = (levels: TileLevel[], prepare?: () => boolean): TileSource => ({ left: 0, near: 0, width: 100, depth: 100, levels, ...prepare && { prepare } });

// Looking straight down: x to the right, z down the screen, `scale` pixels per unit, the point (cx, cz) in the middle.
const plan = (scale: number, cx: number, cz: number, w = 200, h = 200): AxisView => ({
  right: [1, 0, 0], down: [0, 0, 1], front: [0, 1, 0], scale, ox: w / 2 - cx * scale, oy: h / 2 - cz * scale, w, h,
});

// Runs frames until nothing is pending, naming each tile by its build.
function settle(tiles: MapTiles, view: AxisView, frames = 50): number {
  let count = 0;
  do tiles.frame(view);
  while (tiles.pending && ++count < frames);
  return count;
}

describe("MapTiles", () => {
  it("omits interiors above their height limit even when a large cell crosses the near plane", () => {
    const log: string[] = [];
    const tiles = new MapTiles(square([level("room", 50, 1, log, 10, { maxEyeY: 6 })]));
    const at = (y: number): AxisView => ({
      ...plan(1, 0, 0), perspective: { eye: [55, y, 55], focal: 100, near: .1, far: 90 },
    });
    settle(tiles,at(30));
    expect(log).toHaveLength(0);
    settle(tiles,at(4));
    expect(tiles.frame(at(4)).tiles.length).toBeGreaterThan(0);
    expect(tiles.frame(at(30)).tiles).toHaveLength(0);
  });

  it("draws a level only between its zooms", () => {
    const log: string[] = [], tiles = new MapTiles(square([level("far", 50, 0, log, 10, { until: 4 }), level("near", 10, 4, log)]), { slice: 1e9 });
    settle(tiles, plan(2, 50, 50));
    expect(tiles.frame(plan(2, 50, 50)).tiles.every((tile) => tile.level === 0)).toBe(true);
    settle(tiles, plan(10, 55, 55));
    expect(tiles.frame(plan(10, 55, 55)).tiles.every((tile) => tile.level === 1)).toBe(true);
  });

  it("keeps an offscreen house between the sun and the street across a turn, without drawing it twice", () => {
    const log: string[] = [];
    const houses = level("house", 20, 1, log, 10, { ceiling: 5, shadowTop: () => 5 });
    const tiles = new MapTiles(square([houses]), { slice: 1e9 });
    // The target is just west of a tile boundary. A wall at (62, 2, 50) blocks the low eastern sun.
    for (const degrees of [178, 172, 90, 0, 270]) {
      const pose = { yaw: degrees * Math.PI / 180, tilt: .15, zoom: 25, orbitPan: { x: 0, y: 0 } };
      const camera = sceneCamera([0, 100, 0, 100], 5, pose, 800, 400, false, [54, 0, 50]);
      const draw = () => tiles.frame(camera, 1e9, [4, 1, 0]);
      draw();
      const frame = draw();
      const east = (tile: { column: number; row: number }): boolean => tile.column === 3 && tile.row === 2;
      if (degrees === 178) expect(frame.tiles.some(east)).toBe(false);
      if (degrees === 270) expect(frame.tiles.some(east)).toBe(true);
      expect([...frame.tiles, ...(frame.shadowTiles ?? [])].filter(east)).toHaveLength(1);
      expect(tiles.frame(camera).shadowTiles).toBeUndefined();
    }
    expect(log.filter(key => key === "house:3,2")).toHaveLength(1);
  });

  it("only requests extra roofs that can reach the ground in view, and releases them at night", () => {
    const log: string[] = [];
    const houses = level("roof", 10, 0, log, 10, { ceiling: 12, shadowTop: column => column === 6 ? 1 : 12 });
    const tiles = new MapTiles(square([houses]), { idle: 0 });
    const camera = plan(40, 55, 55);
    // A one-unit roof at x=60 cannot reach x=57.5. A twelve-unit roof at x=70 can.
    const draw = () => tiles.frame(camera, 1e9, [.8, .6, 0]);
    draw();
    const day = draw();
    expect(log).toEqual(["roof:5,5", "roof:7,5"]);
    expect(day.shadowTiles?.map(tile => tile.column)).toEqual([7]);
    const released = Array.from({ length: 30 }, () => tiles.frame(camera).released).flat();
    expect(released).toEqual(day.shadowTiles);
  });

  it("evicts an extra caster when a pan needs its budget for a visible tile", () => {
    const houses = level("roof", 10, 0, [], 100, { ceiling: 12, shadowTop: () => 12 });
    const tiles = new MapTiles(square([houses]), { budget: 150 });
    const draw = (x: number) => tiles.frame(plan(40, x, 55), 1e9, [.8, .6, 0]);
    draw(55);
    expect(draw(55).shadowTiles?.length).toBe(1);
    // Both old tiles can shade the new target. The camera must still get its own tile.
    draw(45);
    expect(draw(45).tiles.map(tile => tile.column)).toEqual([4]);
  });

  it("builds the tiles of a level that goes first before the rest and past a full budget", () => {
    const seen = (first: boolean): string[] => {
      const log: string[] = [], tiles = new MapTiles(square([level("detail", 10, 0, log, 100), level("photo", 100, 0, log, 10, { first })]), { budget: 150, slice: 1e9 });
      settle(tiles, plan(10, 55, 55));
      return log;
    };
    expect(seen(false)).not.toContain("photo:0,0");
    expect(seen(true)[0]).toBe("photo:0,0");
  });

  it("builds the walking destination on approach and keeps detail behind the eye for a turn", () => {
    const log: string[] = [], tiles = new MapTiles(square([level("detail", 10, 20, log)]), { slice: 1e9, idle: 0 });
    const eye: AxisView = { ...plan(1, 0, 0), perspective: { eye: [55, 80, 55], focal: 100, near: .1, far: 90, walkingTo: [55, 1, 55] } };
    settle(tiles, eye);
    expect(log).toContain("detail:5,4");
    expect(tiles.frame(eye).tiles).toHaveLength(0);
    eye.perspective!.eye = [55, 1, 55];
    eye.front = [0, 0, -1];
    eye.down = [0, -1, 0];
    settle(tiles, eye);
    expect(tiles.frame(eye).tiles.every(tile => tile.row >= 5)).toBe(true);
    eye.front = [0, 0, 1];
    expect(tiles.frame(eye).tiles.some(tile => tile.row === 4 && tile.column === 5)).toBe(true);
    expect(log.filter(key => key === "detail:5,4")).toHaveLength(1);
  });

  it("gives a real eye fine tiles only near it, where their zoom range holds, and the coarse level out to its far plane", () => {
    const log: string[] = [], tiles = new MapTiles(square([level("ground", 10, 0, log, 10), level("detail", 10, 20, log)]), { slice: 1e9 });
    // At (5, 1, 4) looking along +z, 100 pixels of focal length: detail (20 pixels a unit) holds within 5 units of it.
    const eye: AxisView = { right: [-1, 0, 0], down: [0, -1, 0], front: [0, 0, -1], scale: 5, ox: 100, oy: 100, w: 200, h: 200,
      perspective: { eye: [5, 1, 4], focal: 100, near: .1, far: 90 } };
    settle(tiles, eye);
    const drawn = tiles.frame(eye).tiles;
    const rows = (lvl: number): number[] => [...new Set(drawn.filter((tile) => tile.level === lvl).map((tile) => tile.row))].sort((a, b) => a - b);
    expect(rows(0)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(rows(1)).toEqual([0]);
  });

  it("builds the tiles in view nearest the middle first, a time slice a frame, and draws them from the next frame", () => {
    const log: string[] = [], clock = { now: 0, cost: 5 };
    const tiles = new MapTiles(square([level("near", 10, 4, log, 100, {}, clock)]), { slice: 12, now: () => clock.now });
    // 200 pixels at 10 per unit: 20 units across, the tiles around (55, 55): four whole and their edges.
    const view = plan(10, 55, 55);
    expect(tiles.frame(view).tiles).toEqual([]);
    expect(log[0]).toBe("near:5,5");
    // Two builds of 5 fit the 12 ms slice; a third would carry the frame past it, so it waits.
    expect(log.length).toBe(2);
    expect(tiles.pending).toBeGreaterThan(0);
    expect(tiles.frame(view).tiles.length).toBe(2);
    settle(tiles, view);
    expect(tiles.frame(view).tiles.length).toBe(9);
    expect(new Set(log).size).toBe(log.length);
  });

  it("draws a coarse tile in place of its children until every child in view is built, never both", () => {
    const log: string[] = [], clock = { now: 0, cost: 5 };
    const source = square([level("block", 20, 0, log, 10, { until: 4 }, clock), level("house", 10, 4, log, 100, { standIn: 0 }, clock)]);
    const tiles = new MapTiles(source, { slice: 11, now: () => clock.now }), view = plan(10, 55, 55);
    // The first frame builds the four coarse tiles round the middle before any child.
    tiles.frame(view);
    expect(log.every((name) => name.startsWith("block:"))).toBe(true);
    for (let frame = 0; frame < 40; frame++) {
      const drawn = tiles.frame(view).tiles, parents = new Set(drawn.filter((tile) => tile.level === 0).map((tile) => tile.column + "," + tile.row));
      // The 3 by 3 children in view lie under 2 by 2 parents: each is covered by itself or its parent, once.
      const children = drawn.filter((tile) => tile.level === 1);
      for (const child of children) expect(parents.has((child.column >> 1) + "," + (child.row >> 1))).toBe(false);
      // Once the coarse tiles are in (two a frame), nothing in view is left uncovered.
      if (frame > 1) expect(parents.size * 4 + children.length).toBeGreaterThanOrEqual(9);
      if (!tiles.pending) break;
    }
    expect(tiles.frame(view).tiles.every((tile) => tile.level === 1)).toBe(true);
  });

  it("keeps the vertex budget by dropping the tiles drawn longest ago, never one in view, and hands them back", () => {
    const log: string[] = [], tiles = new MapTiles(square([level("near", 10, 4, log)]), { budget: 1000, slice: 1e9 });
    const west = plan(10, 15, 55), east = plan(10, 85, 55);
    settle(tiles, west);
    const seen = tiles.frame(west).tiles;
    expect(seen.length).toBe(9);
    const after = tiles.frame(east);
    settle(tiles, east);
    expect(tiles.stats().vertices).toBeLessThanOrEqual(1000);
    expect(after.released.length).toBe(8);
    for (const tile of after.released) expect(seen).toContain(tile);
    expect(tiles.frame(east).tiles.some((tile) => after.released.includes(tile))).toBe(false);
  });

  it("drops tiles left out of view for a while even under the budget, but never the coarse ones others fall back on", () => {
    const log: string[] = [], source = square([level("block", 20, 0, log, 10, { until: 4 }), level("house", 10, 4, log, 10, { standIn: 0 })]);
    const tiles = new MapTiles(source, { slice: 1e9, idle: 60 }), west = plan(10, 15, 55), east = plan(10, 85, 55);
    settle(tiles, west);
    const seen = tiles.frame(west).tiles;
    let released = 0;
    for (let frame = 0; frame < 120; frame++) released += tiles.frame(east).released.length;
    expect(released).toBeGreaterThanOrEqual(seen.length);
    const kept = tiles.clear();
    expect(kept.filter((tile) => tile.level === 0).length).toBe(log.filter((name) => name.startsWith("block:")).length);
    expect(kept.filter((tile) => tile.level === 1).every((tile) => tile.column >= 6)).toBe(true);
  });

  it("stops building once the tiles in view fill the budget, and reports nothing pending", () => {
    const log: string[] = [], tiles = new MapTiles(square([level("near", 10, 4, log, 400)]), { budget: 1000, slice: 1e9 });
    settle(tiles, plan(10, 55, 55));
    expect(tiles.frame(plan(10, 55, 55)).tiles.length).toBe(3);
    expect(tiles.pending).toBe(0);
  });

  it("leaves the first frame alone, prepares its source in slices before building any tile, and skips tiles with nothing to draw", () => {
    const log: string[] = [], clock = { now: 0, cost: 0 };
    let steps = 0;
    const empty = { ...level("near", 10, 4, log), box: (column: number, row: number) => column === 5 ? null : [column * 10, column * 10 + 10, row * 10, row * 10 + 10] as const };
    const tiles = new MapTiles(square([empty], () => { clock.now += 5; return ++steps >= 4; }), { slice: 8, now: () => clock.now });
    const view = plan(10, 55, 55);
    tiles.frame(view);
    expect([steps, log.length, tiles.pending]).toEqual([0, 0, 1]);
    tiles.frame(view);
    expect([steps, log.length]).toEqual([2, 0]);
    settle(tiles, view);
    expect(log.some((name) => name.startsWith("near:5,"))).toBe(false);
    expect(log.length).toBe(6);
  });

  it("takes one idle step of its source a frame, once every tile in view is built, and stays pending until the steps are done", () => {
    const log: string[] = [];
    let steps = 0;
    const source: TileSource = { ...square([level("near", 10, 4, log, 10)]), idle: () => ++steps >= 3 };
    const tiles = new MapTiles(source, { slice: 1e9 }), view = plan(10, 55, 55);
    tiles.frame(view);
    expect([steps, log.length, tiles.pending]).toEqual([0, 9, 9]);
    tiles.frame(view);
    expect([steps, tiles.pending]).toEqual([1, 1]);
    tiles.frame(view);
    expect([steps, tiles.pending]).toEqual([2, 1]);
    tiles.frame(view);
    expect([steps, tiles.pending]).toEqual([3, 0]);
    tiles.frame(view);
    expect(steps).toBe(3);
  });

  it("drains multiple idle steps within the slice when drainIdle is enabled for software rasterizers", () => {
    const log: string[] = [];
    let steps = 0;
    const source: TileSource = { ...square([level("near", 10, 4, log, 10)]), idle: () => ++steps >= 4 };
    const tiles = new MapTiles(source, { slice: 250, drainIdle: true }), view = plan(10, 55, 55);
    tiles.frame(view);
    expect([steps, log.length, tiles.pending]).toEqual([0, 9, 9]);
    tiles.frame(view);
    expect([steps, tiles.pending]).toEqual([4, 0]);
  });

  it("hands a tile's arrays over once, and gives back every tile on clear", () => {
    const log: string[] = [], tiles = new MapTiles(square([level("near", 10, 4, log, 10)]), { slice: 1e9 });
    settle(tiles, plan(10, 55, 55));
    const drawn = tiles.frame(plan(10, 55, 55)).tiles;
    expect(drawn[0]?.take()?.flats.length).toBe(60);
    expect(drawn[0]?.take()).toBeNull();
    expect(drawn[0]?.vertices).toBe(10);
    expect(tiles.clear()).toEqual(expect.arrayContaining([...drawn]));
    expect(tiles.stats()).toMatchObject({ resident: 0, vertices: 0 });
  });

  it("replaces a coarse block tile when its finer house children are drawn in a deep perspective view", () => {
    const log: string[] = [];
    const source = square([level("block", 20, 0, log, 10, { until: 4 }), level("house", 10, 4, log, 10, { standIn: 0 })]);
    const tiles = new MapTiles(source, { slice: 1e9 });
    // Deep perspective camera whose far plane crosses the until/from boundary (focal/far < 4).
    const eye = eyeCamera([50, 20, 115], 0, 0.25, 55, 800, 500, 400);
    settle(tiles, eye);
    const drawn = tiles.frame(eye).tiles;
    const fineParents = new Set(drawn.filter((t) => t.level === 1).map((t) => `${Math.floor(t.column / 2)},${Math.floor(t.row / 2)}`));
    const coarseDrawn = drawn.filter((t) => t.level === 0).map((t) => `${t.column},${t.row}`);
    expect(fineParents.size).toBeGreaterThan(0);
    for (const parent of coarseDrawn) expect(fineParents.has(parent)).toBe(false);
  });
});

it("keeps the ground while district detail loads, reuses it on a turn and frees it under pressure", () => {
  const built: string[] = [];
  let loading = true;
  const tiles = new MapTiles(square([level("base", 100, 0, built), level("near", 100, .3, built, 150,
    { district: true, pending: () => loading })]));
  const view = plan(3, 50, 50);
  const draw = (district: boolean, budget = 1000) => tiles.frame(view, 100, undefined, district, budget);
  draw(false);
  expect(draw(false).tiles.map(t => t.level)).toEqual([0]);
  expect(tiles.pending).toBe(0);
  expect(draw(true).tiles.map(t => t.level)).toEqual([0]);
  expect(tiles.pending).toBe(1);
  loading = false;
  draw(true);
  expect(draw(true).tiles.map(t => t.level)).toEqual([0, 1]);
  draw(false);
  draw(true);
  expect(built).toEqual(["base:0,0", "near:0,0"]);
  expect(draw(false, 120).released.map(t => t.level)).toEqual([1]);
  expect(draw(false).tiles.map(t => t.level)).toEqual([0]);
});

it("keeps the previous roof on screen until the full replacement is ready", () => {
  const built: string[] = [], view = plan(4, 50, 50);
  const old = level("plain", 100, 0, built), next = level("real", 100, 0, built);
  const tiles = new MapTiles(square([old]));
  tiles.frame(view);
  const before = tiles.frame(view).tiles[0]!;
  tiles.refine(square([next]));
  expect(tiles.frame(view).tiles[0]).toBe(before);
  const ready = tiles.frame(view);
  expect(ready.tiles).toHaveLength(1);
  expect(ready.tiles[0]).not.toBe(before);
  expect(ready.released).toContain(before);
  expect(built).toEqual(["plain:0,0", "real:0,0"]);
});

it("dissolves each finished survey tile over its own stand-in, then releases the old one", () => {
  let now = 0;
  const built: string[] = [], view = plan(4, 50, 50);
  const tiles = new MapTiles(square([level("plain", 100, 0, built)]), { fade: 250, now: () => now });
  tiles.frame(view);
  const before = tiles.frame(view).tiles[0]!;
  tiles.refine(square([level("survey", 100, 0, built)]));
  tiles.frame(view);
  const next = tiles.frame(view).tiles.find(tile => tile !== before)!;
  now = 125;
  const blend = tiles.frame(view);
  expect(blend.tiles).toContain(before);
  expect(blend.fades?.get(before)).toBe(-.5);
  expect(blend.fades?.get(next)).toBe(.5);
  expect(blend.released).not.toContain(before);
  now = 250;
  const done = tiles.frame(view);
  expect(done.tiles).toEqual([next]);
  expect(done.released).toContain(before);
  expect(tiles.pending).toBe(0);
});

it("a zoom cache limit never leaves holes in the base map while a survey arrives", () => {
  const built: string[] = [], view = plan(2, 50, 50);
  const tiles = new MapTiles(square([level("ground", 50, 0, built), level("block", 50, 0, built)]));
  for (let frame = 0; frame < 5; frame++) tiles.frame(view, 100, undefined, false, 120, true);
  expect(tiles.frame(view, 100, undefined, false, 120, true).tiles.length).toBe(8);
  tiles.refine(square([level("ground", 50, 0, built), level("roof", 50, 0, built)]));
  for (let frame = 0; frame < 5; frame++) expect(tiles.frame(view, 100, undefined, false, 120, true).tiles.length).toBe(8);
});

it("a roof survey keeps ground buffers and replaces only the changed buildings", () => {
  const built: string[] = [], view = plan(4, 50, 50);
  const ground = { ...level("road", 100, 0, built), keepOnRoofChange: true };
  const tiles = new MapTiles(square([ground, level("plain", 100, 0, built)]));
  tiles.frame(view, 100);
  const road = tiles.frame(view, 100).tiles[0]!;
  tiles.refine(square([ground, level("survey", 100, 0, built)]));
  for (let frame = 0; frame < 4; frame++) expect(tiles.frame(view, 100).tiles[0]).toBe(road);
  expect(built).toEqual(["road:0,0", "plain:0,0", "survey:0,0"]);
});

it("keeps coarse ground and stand-in blocks on idle in automatic mode while evicting idle fine tiles", () => {
  const built: string[] = [];
  const source = square([
    level("ground", 20, 0, built, 10),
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
  // Looking across the whole 5x5 grid (25 ground + 25 block tiles): first two builds must cover center ground AND block.
  tiles.frame(plan(2, 50, 50), 11, undefined, true, 1e6, false);
  expect(built.slice(0, 2)).toEqual(["ground:2,2", "block:2,2"]);
});

it("warms coarse ground and block tiles at the flight destination ahead of arrival", () => {
  const built: string[] = [];
  const source = square([
    level("ground", 20, 0, built, 10),
    level("block", 20, 0, built, 10, { until: 4 }),
    level("house", 10, 4, built, 10, { standIn: 1 }),
  ]);
  const tiles = new MapTiles(source, { slice: 1e9 });
  const west = plan(2, 15, 55), eastStreet = plan(10, 85, 55);
  // Settle west first, then begin flying toward east at street zoom.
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
    level("ground", 20, 0, built, 10),
    level("block", 20, 0, built, 10, { until: 4 }),
    level("house", 10, 4, built, 10, { standIn: 1 }),
  ]);
  const tiles = new MapTiles(source, { slice: 1e9, idle: 300, now: () => clock });
  const street = plan(10, 50, 50), city = plan(2, 50, 50);
  for (let i = 0; i < 4; i++) { clock += 16; tiles.frame(street, 1e9, undefined, true, 1e6, true); }
  // Return to city view and paint only 2 frames over 13 seconds (far fewer than idle=300 frames).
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
