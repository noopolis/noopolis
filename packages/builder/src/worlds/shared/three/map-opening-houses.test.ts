import { expect, it } from "vitest";
import type { AxisView } from "../layout/index.ts";
import { MapTiles, type TileSource } from "./map-tiles.ts";

const view: AxisView = { right: [1,0,0], down: [0,0,1], front: [0,1,0], scale: 1, ox: 0, oy: 0, w: 40, h: 20 };

function build(generation = () => 0, version = () => 0) {
  const calls: string[] = [];
  const data = (n: number) => ({ flats: new Float32Array(6 * n) });
  const source: TileSource = {
    generation, left: 0, near: 0, width: 40, depth: 20,
    levels: [
      { size: 20, from: 0, until: 1, floor: 0, ceiling: 5, box: x => [20*x, 20*x+20, 0, 20], build: () => data(360) },
      { size: 10, from: 1, floor: 0, ceiling: 5, standIn: 0, drawnFrom: version, box: (x,z) => [10*x,10*x+10,10*z,10*z+10],
        build: x => { calls.push("full"+x); return data(50); } },
    ],
    openingHouses: { level: 1, *build(x, _z, _camera, _sun, keep) {
      yield;
      calls.push("part"+x);
      keep((function* () { yield; calls.push("rest"+x); return data(50); })());
      return data(20);
    } },
  };
  const tiles = new MapTiles(source, { budget: 1000, slice: 1e6 });
  const draw = (camera = view, priority = true) => tiles.frame(camera, 1e6, undefined, true, 1000, false, priority ? "prioritize" : undefined);
  return { tiles, calls, draw };
}

it("keeps a block over a family that cannot fit, then fills the cache in the original order", () => {
  const { tiles, calls, draw } = build();
  draw(); draw();
  expect(calls).toHaveLength(4);
  expect(calls.every(c => c.startsWith("part"))).toBe(true);
  expect(draw().tiles.map(t => t.level).sort()).toEqual([0,1,1,1,1]);
  expect(tiles.stats().visiblePending).toBe(false);
  expect(tiles.pending).toBeGreaterThan(0);
  for (let i=0; i<6; i++) draw(view,false);
  const reference = build();
  for (let i=0; i<6; i++) reference.draw(view,false);
  expect(calls.slice(4,8).every(c => c.startsWith("rest"))).toBe(true);
  expect(calls.slice(4).map(c => c.replace("rest", "full"))).toEqual(reference.calls);
  expect(tiles.stats().vertices).toEqual(reference.tiles.stats().vertices);
  expect(tiles.pending).toBe(0);
});

it("falls back to the complete block when a pan uncovers an unfinished house", () => {
  const { draw, tiles } = build();
  draw(); draw();
  const next = draw({ ...view, ox: 1 },false);
  expect(next.tiles.map(t => t.level)).toEqual([0,0]);
  tiles.clear();
  expect(tiles.pending).toBe(0);
});

it("continues the same houses when a survey changes another block", () => {
  let generation = 0;
  const { calls, draw, tiles } = build(() => generation);
  draw(); draw();
  generation++;
  draw();
  expect(tiles.stats().visiblePending).toBe(false);
  draw(view, false);
  expect(calls.slice(4, 8).map(c => c.slice(0, 4))).toEqual(["rest", "rest", "rest", "rest"]);
});

it("discards the unfinished geometry of a house whose own roof changed", () => {
  let generation = 0;
  const { calls, draw } = build(() => generation, () => generation);
  draw(); draw(); draw();
  generation++;
  draw(view, false);
  expect(calls.slice(4).some(c => c.startsWith("full"))).toBe(true);
  expect(calls.some(c => c.startsWith("rest"))).toBe(false);
});
