import assert from "node:assert/strict";
import { test } from "vitest";
import { cityMap } from "./city-map-data.ts";
import { bystanders } from "./street-accident-bystanders.ts";

test("walkers and bicycles wait outside the cars, without shifting a crossing on a different level", () => {
  const car = { at: [3, .316, 4], mode: "car", heading: 0, moving: true };
  assert.equal(bystanders([car]), undefined);
  const avoid = bystanders([{ ...car, damage: {} }, { ...car, at: [3, .316, 5] }])!;
  const walker = avoid([5, .316, 4, 0], false)!, bike = avoid([3, .316, 4, 0], true)!;
  assert.ok(walker[2]! < 3.32 || walker[2]! > 5.68);
  assert.ok(bike[2]! < 3.06 || bike[2]! > 5.94);
  assert.equal(walker[4], 0);
  assert.equal(avoid([3, 5, 4, 0], false), undefined);
  assert.equal(avoid([8, .316, 4, 0], false), undefined);
});

test("the walker starts beside the door and walks towards the kerb on the local driving side", () => {
  const out = (right: boolean, elapsed: number) => bystanders([{ at: [3, .316, 4], mode: "car", heading: 0,
    damage: { right, driver: { id: "driver/1", elapsed } } }])!.drivers[0]!;
  assert.ok(out(true, 0).moving && out(true, 0).at[2]! < 4);
  assert.ok(out(true, 4).at[2]! < out(true, 0).at[2]!);
  assert.ok(out(false, 4).at[2]! > out(false, 0).at[2]!);
  assert.ok(!out(false, 4).moving);
});

test("a driver steps around a lamp and stops off the road when the pavement is free", () => {
  const town = cityMap("berlin");
  const map = { ...town, ways: [], water: [], rails: [], cover: [], trees: [], buildingsNear: () => [],
    furniture: [{ kind: "lamp" as const, at: [3, 4.73] as [number, number] }] };
  const walk = (elapsed: number) => bystanders([{ at: [3, .316, 4], mode: "car", heading: 0,
    damage: { right: false, driver: { id: "driver/1", elapsed } } }], map)!.drivers[0]!;
  for (const t of [0, .05, .2, .5, 1]) {
    const { at } = walk(t);
    assert.ok(Math.hypot(at[0]! - 3, at[2]! - 4.73) > .21);
  }
  assert.ok(walk(1).at[2]! > 4.7);
});

test("drivers clear concrete barriers, bridge parapets, and wide roads onto off-road pavement", () => {
  const town = cityMap("berlin");
  const map = {
    ...town,
    ways: [
      { kind: "main" as const, flags: 0, layer: 0, lanes: 4, points: [[-20, 4], [20, 4]] as [number, number][] },
      { kind: "steps" as const, flags: 1, layer: 0, lanes: 0, points: [[-1, 6.2], [6, 6.2]] as [number, number][] },
    ],
    barriers: [{ kind: "wall" as const, points: [[-1, 6.8], [6, 6.8]] as [number, number][] }],
    water: [], rails: [], cover: [], trees: [], furniture: [], buildingsNear: () => [],
  };
  const waiting = bystanders([{ at: [3, .316, 4], mode: "car", heading: 0,
    damage: { right: false, driver: { id: "driver/bar", elapsed: 20 } } }], map)!.drivers[0]!;
  assert.ok(!waiting.moving);
  // Must stand completely off the 4-lane carriageway and clear of the steps bridge and wall.
  assert.ok(Math.abs(waiting.at[2]! - 4) > 2.2);
  assert.ok(Math.abs(waiting.at[2]! - 6.2) > .7 || waiting.at[0]! < -1.2 || waiting.at[0]! > 6.2);
});

test("car 0 driver boards the tow truck cab and terrain maps lift drivers to ground height", () => {
  const town = cityMap("berlin");
  const hilly = { ...town, hasTerrain: true, groundOffset: () => 16.5, ways: [], barriers: [], water: [], rails: [], cover: [], trees: [], furniture: [], buildingsNear: () => [] };
  const board = (remaining: number) => bystanders([{ at: [3, 16.9, 4], mode: "car", heading: 0,
    damage: { right: false, driver: { id: "driver/tow", elapsed: 90, board: { at: [7, 4.6], in: remaining } } } }], hilly)!.drivers;
  const walking = board(1.5);
  assert.equal(walking.length, 1);
  assert.ok(walking[0]!.moving);
  assert.ok(Math.abs(walking[0]!.at[1]! - (0.33 + 0.08 + 16.5)) < 1e-4);
  assert.deepEqual(board(0), []);
});
