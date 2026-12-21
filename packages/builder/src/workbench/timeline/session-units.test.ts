import assert from "node:assert/strict";
import { test } from "vitest";
import { dayOfYear, monthDay, ticksFrom, ticksShown } from "./session-units.ts";

test("days of the year round-trip through a month and a day", () => {
  assert.deepEqual(monthDay(0), { month: 0, day: 1 });
  assert.deepEqual(monthDay(105), { month: 3, day: 16 });
  assert.deepEqual(monthDay(364), { month: 11, day: 31 });
  for (let day = 0; day < 365; day++) {
    const { month, day: date } = monthDay(day);
    assert.equal(dayOfYear(month, date), day);
  }
});

test("a value left as shown keeps its exact tick count", () => {
  assert.equal(ticksShown(7, 1 / 12), 0.6);
  assert.equal(ticksFrom("0.6", 7, 1 / 12), 7);
  assert.equal(ticksFrom("2", 7, 1 / 12), 24);
  assert.equal(ticksFrom("0", undefined, 1), 1);
});
