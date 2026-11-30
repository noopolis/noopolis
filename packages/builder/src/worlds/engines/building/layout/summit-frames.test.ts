import assert from "node:assert/strict";
import { test } from "vitest";
import { frameOf, roomCorners } from "./summit-frames.ts";

test("a framed room keeps its eight corners in view around the label", () => {
  const corners = roomCorners({ center: [10, 1, -4] }, { rw: 2, rd: 1 });
  assert.equal(corners.length, 8);
  const frame = frameOf(corners);
  assert.deepEqual(frame.center.map((n) => +n.toFixed(3)), [10, 1.71, -4]);
  assert.deepEqual(frame.bounds.map((n) => +n.toFixed(3)), [8.78, 11.22, -4.64, -3.36]);
  assert.equal(+frame.height.toFixed(3), 2.58);
});
