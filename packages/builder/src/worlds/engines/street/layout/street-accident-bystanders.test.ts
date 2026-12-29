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
