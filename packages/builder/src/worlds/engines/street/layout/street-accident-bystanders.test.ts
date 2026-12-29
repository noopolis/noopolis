import assert from "node:assert/strict";
import { test } from "vitest";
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
