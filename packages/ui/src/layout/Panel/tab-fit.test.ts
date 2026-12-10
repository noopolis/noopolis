import assert from "node:assert/strict";
import { test } from "vitest";
import { fitTabs } from "./tab-fit.ts";

test("every tab shows when the row has room", () => {
  assert.deepEqual(fitTabs([40, 30, 30], 120, 10, 40, 0), { shown: [0, 1, 2], more: [] });
});

test("tabs that do not fit go under More, in order, and the current tab always shows", () => {
  const widths = [45, 29, 34, 30, 54, 36, 58, 29];
  assert.deepEqual(fitTabs(widths, 322, 10, 52, 0), { shown: [0, 1, 2, 3, 4], more: [5, 6, 7] });
  assert.deepEqual(fitTabs(widths, 322, 10, 52, 7), { shown: [0, 1, 2, 3, 7], more: [4, 5, 6] });
});
