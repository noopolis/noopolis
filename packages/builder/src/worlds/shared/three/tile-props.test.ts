import assert from "node:assert/strict";
import { test } from "vitest";
import { MapTile } from "./map-tiles.ts";
import { TileProps } from "./tile-props.ts";
import type { TileProp } from "./map-tiles-view.ts";
import type { AxisView } from "../layout/index.ts";

test("a repeated prop uses one instanced draw, changes detail and releases the previous geometry", () => {
  const prop: TileProp = { far: new Float32Array(18), near: new Float32Array(54), at: [1, 2, 3], scale: .5, yaw: .2 };
  const tiles = [1, 2].map(column => ({
    tile: new MapTile(1, column, 0, { flats: new Float32Array(), props: [prop, prop] }), flats: [], facades: [],
  }));
  const view: AxisView = { right: [1, 0, 0], down: [0, 0, 1], front: [0, -1, 0], scale: 8, ox: 100, oy: 100, w: 200, h: 200 };
  const draws = new TileProps();
  const far = draws.visible(tiles, view);
  assert.equal(far.length, 1);
  assert.equal(far[0]!.instanceCount, 4);
  assert.equal(far[0]!.getAttribute("position").count, 3);
  assert.equal(draws.visible(tiles, view), far);
  let disposed = 0;
  far[0]!.addEventListener("dispose", () => disposed++);
  const near = draws.visible(tiles, { ...view, scale: 50 });
  assert.equal(disposed, 1);
  assert.equal(near[0]!.getAttribute("position").count, 9);
  const transform = near[0]!.getAttribute("itemDeformation");
  assert.equal(transform.getX(0), 1);
  assert.equal(transform.getY(0), 1);
  assert.equal(transform.getZ(0), 0, "treePoint must leave the entire pole above its fork at ground level");
  assert.equal(near[0]!.getAttribute("itemIdle").getX(0), 1, "treePoint must keep a prop's width over its whole height");
  const generation = draws.generation;
  for (const x of [1, 1.5, 2]) {
    const perspective = { eye: [x, 2, 4], focal: 140, near: .1, far: 100 };
    assert.equal(draws.visible(tiles, { ...view, perspective }), near);
    assert.equal(draws.generation, generation);
  }
  near[0]!.addEventListener("dispose", () => disposed++);
  const perspective = { eye: [8, 2, 4], focal: 140, near: .1, far: 100 };
  assert.equal(draws.visible(tiles, { ...view, perspective })[0]!.getAttribute("position").count, 3);
  draws.dispose();
  assert.equal(disposed, 2);
});

test("rigid stone instances carry their length and ground gradient separately from wind-blown trees", () => {
  const prop: TileProp = { far: new Float32Array(18), near: new Float32Array(54), at: [1, 2, 3], scale: .5, yaw: .2,
    masonry: { length: 1.25, heightScale: .75, riseX: .125, riseZ: -.25 } };
  const draws = new TileProps();
  const tiles = [{ tile: new MapTile(1, 0, 0, { flats: new Float32Array(), props: [prop] }), flats: [], facades: [] }];
  const view: AxisView = { right: [1, 0, 0], down: [0, 0, 1], front: [0, -1, 0], scale: 12, ox: 0, oy: 0, w: 200, h: 200 };
  const [stone] = draws.visible(tiles, view);
  assert.equal(stone!.getAttribute("itemRoom").getX(0), 16);
  assert.equal(stone!.getAttribute("itemGait").getX(0), .75);
  const transform = stone!.getAttribute("itemDeformation");
  assert.deepEqual([transform.getX(0), transform.getY(0), transform.getZ(0)], [1.25, .125, -.25]);
  assert.equal(draws.visible(tiles, { ...view, scale: 6 }).length, 0);
  assert.equal(draws.visible(tiles, view).length, 1);
  const city = { eye: [1, 140, 3], focal: 960, near: .1, far: 1000 };
  assert.equal(draws.visible(tiles, { ...view, perspective: city }).length, 0);
  assert.equal(draws.visible(tiles, { ...view, perspective: { ...city, eye: [1, 28, 3] } }).length, 1);
  draws.dispose();
});

test("building-owned props hide when their building opens and keepFar masonry stays visible afar", () => {
  const statue: TileProp = { far: new Float32Array(18), near: new Float32Array(54), at: [1, 2, 3], scale: 1, yaw: 0,
    building: 42, masonry: { length: 1, riseX: 0, riseZ: 0, heightScale: 1, keepFar: true } };
  const draws = new TileProps();
  const tiles = [{ tile: new MapTile(2, 0, 0, { flats: new Float32Array(), props: [statue] }), flats: [], facades: [] }];
  const view: AxisView = { right: [1, 0, 0], down: [0, 0, 1], front: [0, -1, 0], scale: 4, ox: 0, oy: 0, w: 200, h: 200 };
  assert.equal(draws.visible(tiles, view).length, 1, "keepFar masonry stays drawn at city scale");
  assert.equal(draws.visible(tiles, view, new Set([42])).length, 0, "opened cutaway hides its building props");
  assert.equal(draws.visible(tiles, view, new Set([99])).length, 1, "unrelated hidden buildings keep props visible");
  draws.dispose();
});

test("a rigid painted prop shares its model with other paints and keeps still in the wind", () => {
  const model = new Float32Array(18), prop = (ink: readonly [number, number, number]): TileProp => ({ far: model, near: model, at: [1, 2, 3], scale: .5, yaw: 0, ink });
  const tiles = [{ tile: new MapTile(1, 0, 0, { flats: new Float32Array(), props: [prop([.25, .5, .75]), prop([1, 0, 0])] }), flats: [], facades: [] }];
  const view: AxisView = { right: [1, 0, 0], down: [0, 0, 1], front: [0, -1, 0], scale: 12, ox: 0, oy: 0, w: 200, h: 200 };
  const draws = new TileProps(), made = draws.visible(tiles, view);
  assert.equal(made.length, 1);
  assert.equal(made[0]!.instanceCount, 2);
  assert.equal(made[0]!.getAttribute("itemRoom").getX(0), 0, "only a room of 8 takes the tree path");
  assert.deepEqual([0, 1].map((i) => made[0]!.getAttribute("itemInk").getX(i)), [.25, 1]);
  draws.dispose();
});

test("bicycles and boats take their own levels, and leave the picture behind the camera", () => {
  const model = (corners: number): Float32Array => new Float32Array(corners * 6);
  const at = (x: number, more: Partial<TileProp>): TileProp => ({ near: model(9), mid: model(6), far: model(3), at: [x, 0, 0], scale: 1, yaw: 0, ...more });
  const draws = new TileProps(), focal = 840;
  const seen = (props: TileProp[], forward: number): number[] => draws.visible(
    [{ tile: new MapTile(1, 0, 0, { flats: new Float32Array(), props }), flats: [], facades: [] }],
    { right: [0, 0, forward], down: [0, -1, 0], front: [-forward, 0, 0], scale: 1, ox: 0, oy: 0, w: 1440, h: 900, perspective: { eye: [0, 0, 0], focal, near: .1, far: 1000 } },
  ).map((g) => g.getAttribute("position").count);
  assert.deepEqual([3, 10, 40, 100].map((x) => seen([at(x, { rigid: true })], 1)[0]), [9, 6, 3, undefined]);
  assert.deepEqual([8, 25, 100].map((x) => seen([at(x, { bob: true })], 1)[0]), [9, 6, 3]);
  assert.deepEqual([20, 50, 100].map((x) => seen([at(x, { bob: true, lengthScale: 1 })], 1)[0]), [9, 6, 3], "a houseboat stays whole farther out");
  assert.deepEqual(seen([at(20, { rigid: true })], -1), [], "nothing behind the camera");
  assert.equal(seen([at(3, { rigid: true })], -1).length, 1, "but what stands close may still throw a shadow into view");
  draws.dispose();
});

test("a slim rigid prop takes its wider shape in the distance, and one without such a shape keeps its far model", () => {
  const plain: TileProp = { near: new Float32Array(54), far: new Float32Array(18), at: [1, 0, 3], scale: .5, yaw: 0, rigid: true };
  const prop: TileProp = { ...plain, distant: new Float32Array(36) };
  const view: AxisView = { right: [1, 0, 0], down: [0, 0, 1], front: [0, -1, 0], scale: 30, ox: 0, oy: 0, w: 200, h: 200 };
  for (const [item, scale, vertices] of [[prop, 30, 3], [prop, 20, 6], [plain, 20, 3]] as const) {
    const draws = new TileProps(), tiles = [{ tile: new MapTile(1, 0, 0, { flats: new Float32Array(), props: [item] }), flats: [], facades: [] }];
    assert.equal(draws.visible(tiles, { ...view, scale })[0]!.getAttribute("position").count, vertices);
    draws.dispose();
  }
});

test("a plant is marked for the night light of the trees and keeps the flags of a rigid prop", () => {
  const prop: TileProp = { near: new Float32Array(54), far: new Float32Array(18), at: [1, 0, 3], scale: .5, yaw: 0, rigid: true };
  const tiles = [{ tile: new MapTile(1, 0, 0, { flats: new Float32Array(), props: [prop, { ...prop, plant: true }] }), flats: [], facades: [] }];
  const view: AxisView = { right: [1, 0, 0], down: [0, 0, 1], front: [0, -1, 0], scale: 50, ox: 100, oy: 100, w: 200, h: 200 };
  const room = new TileProps().visible(tiles, view)[0]!.getAttribute("itemRoom"), [plain, plant] = [room.getX(0), room.getX(1)];
  assert.equal(plain, 24);
  assert.ok(plant! > 24.1 && plant! < 24.9);
  // Halves and quarters of the number switch smooth normals, indoor light and window figures (scene-vertex.ts).
  for (const step of [1, 2, 4]) assert.equal(Math.floor(plant! / step), Math.floor(plain! / step));
});

test("a café's tables stand near the eye in the Detailed look, and come in after closing on a winter's evening", () => {
  const model = new Float32Array(18), closes = 22 * 60, table = (at: number, last: number): TileProp =>
    ({ near: model, far: model, at: [at, 0, 0], scale: .4, yaw: 0, ink: [1, 1, 1], rigid: true, look: "detailed", closes: last });
  const tiles = [{ tile: new MapTile(1, 0, 0, { flats: new Float32Array(), props: [table(0, closes), table(1, 0)] }), flats: [], facades: [] }];
  const view: AxisView = { right: [1, 0, 0], down: [0, 0, 1], front: [0, -1, 0], scale: 70, ox: 0, oy: 0, w: 200, h: 200 }, draws = new TileProps();
  const drawn = (scale: number, detailed: boolean, day?: number, minute?: number): number =>
    draws.visible(tiles, { ...view, scale }, undefined, null, detailed, { day, minute }).reduce((sum, { instanceCount }) => sum + instanceCount, 0);
  assert.deepEqual([drawn(70, true), drawn(70, false), drawn(12, true)], [2, 0, 0]);
  const winter = 350, summer = 180;
  assert.deepEqual([drawn(70, true, winter, closes - 5), drawn(70, true, winter, closes + 5), drawn(70, true, winter, 60), drawn(70, true, winter, 600)], [2, 1, 1, 2]);
  assert.equal(drawn(70, true, summer, closes + 5), 2);
  draws.dispose();
});
