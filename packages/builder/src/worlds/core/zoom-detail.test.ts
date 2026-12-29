import assert from "node:assert/strict";
import { test } from "vitest";
import { pinLook } from "./look.ts";
import { DetailPressure, DetailRange, roomDetail } from "./zoom-detail.ts";

test("the plain map becomes a district, then a street, without oscillating at the border", () => {
  const range = new DetailRange();
  assert.equal(range.update(1, "high"), 0);
  assert.equal(range.update(5, "high"), 1);
  assert.equal(range.update(8, "high"), 2);
  for (let i = 0; i < 10; i++) {
    assert.equal(range.update(7.5, "high"), 2);
    assert.equal(range.update(8.5, "high"), 2);
  }
  assert.equal(range.update(5, "high"), 1);
  assert.equal(range.update(4.5, "high"), 1);
  assert.equal(range.update(2, "high"), 0);
  assert.equal(range.update(8, "low"), 0);
  assert.equal(range.update(10, "medium"), 1);
  assert.equal(range.update(22, "low"), 2);
});

test("sustained slow frames and memory pressure lower the limit in steps, then recover slowly", () => {
  const load = new DetailPressure();
  let time = 0;
  const samples = (count: number, ms: number, heap = 0) => {
    for (let i = 0; i < count; i++) load.note(time += ms, ms, heap);
    return load.tier("high");
  };
  assert.equal(samples(1, 150), "high");
  assert.equal(samples(44, 35), "medium");
  assert.equal(samples(45, 35), "medium");
  assert.equal(samples(90, 35), "low");
  assert.equal(samples(180, 16), "low");
  assert.equal(samples(405, 16), "medium");
  assert.equal(samples(540, 16), "high");
  assert.equal(samples(45, 16, .9), "medium");
  assert.equal(load.tier("low"), "low");
});

test("a saved or pinned style wins, and an automatic room is close range only", (t) => {
  t.onTestFinished(() => pinLook(null));
  assert.equal(roomDetail(1), true);
  assert.equal(roomDetail(100), false);
  for (const look of ["pixel", "current"] as const) {
    pinLook(look);
    assert.equal(roomDetail(0), false);
  }
  pinLook("detailed");
  assert.equal(roomDetail(4), true);
});

test("the smallest screen can still shed two layers of cached geometry and recover at 30 Hz", () => {
  const load = new DetailPressure();
  let time = 0;
  const draw = (count: number, gap: number, heap = 0) => {
    for (let i = 0; i < count; i++) load.note(time += gap, gap, heap, true);
    return load.vertices("low");
  };
  assert.equal(draw(45, 33.3), 1_500_000);
  assert.equal(draw(45, 50), 1_200_000);
  assert.equal(draw(90, 50), 900_000);
  assert.equal(draw(270, 33.3, .8), 900_000);
  assert.equal(draw(45, 33.3), 1_200_000);
  assert.equal(draw(270, 33.3), 1_500_000);
});
