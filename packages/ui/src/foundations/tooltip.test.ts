import assert from "node:assert/strict";
import { test } from "vitest";
import { TOOLTIP_DELAY_MS, tipPosition } from "./tooltip.ts";

test("tooltips share one quick delay, between 150 and 300 ms", () => {
  assert.ok(TOOLTIP_DELAY_MS >= 150 && TOOLTIP_DELAY_MS <= 300);
});

test("a tip sits under its control, flips above near the bottom and stays inside the view", () => {
  const view = { width: 400, height: 300 }, size = { width: 100, height: 20 };
  assert.deepEqual(tipPosition({ left: 100, top: 50, width: 40, height: 20 }, size, view), { left: 70, top: 76 });
  assert.deepEqual(tipPosition({ left: 100, top: 270, width: 40, height: 20 }, size, view), { left: 70, top: 244 });
  assert.deepEqual(tipPosition({ left: 380, top: 50, width: 20, height: 20 }, size, view), { left: 292, top: 76 });
  assert.deepEqual(tipPosition({ left: 0, top: 50, width: 10, height: 20 }, size, view), { left: 8, top: 76 });
});
