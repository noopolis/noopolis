import assert from "node:assert/strict";
import { test } from "vitest";
import { flowSlot, routeEndFade } from "./street-flow-slots.ts";

test("flow slots spread nearly evenly for any count", () => {
  for (const count of [3, 8, 21]) {
    const slots = Array.from({ length: count }, (_, k) => flowSlot(0.3, k)).sort((a, b) => a - b);
    const gaps = slots.map((slot, i) => (slots[i + 1] ?? slots[0]! + 1) - slot);
    assert.ok(Math.min(...gaps) > 0.3 / count, `smallest gap ${Math.min(...gaps)} for ${count}`);
  }
});

test("vehicles fade only near the ends of an open route", () => {
  const open = { points: new Float32Array([0, 0, 100, 0]), length: 100 };
  const closed = { points: new Float32Array([0, 0, 50, 0, 50, 50, 0, 0]), length: 170 };
  assert.equal(routeEndFade(open, 50, 4), 1);
  assert.ok(routeEndFade(open, 1, 4) < 0.3 && routeEndFade(open, 99, 4) < 0.3);
  assert.equal(routeEndFade(closed, 1, 4), 1);
});
