import assert from "node:assert/strict";
import { test } from "vitest";
import { wheelZoomStep } from "./zoom.ts";

const wheel = (scale: number, deltaY: number, deltaMode = 0, ctrlKey = false): number =>
  scale + wheelZoomStep(scale, { deltaY, deltaMode, ctrlKey }, 800);
const near = (value: number, expected: number): void => assert.ok(Math.abs(value - expected) < 1e-10, `${value} differs from ${expected}`);

test("fine scroll distances accumulate even below one percent, independent of event count", () => {
  let scale = 0.7;
  for (let i = 0; i < 100; i++) scale = wheel(scale, -1);
  near(scale, wheel(0.7, -100));
  near(scale, 0.7 * 1.04);
  near(wheel(scale, 100), 0.7);
  assert.ok(wheel(1, 1) < 1 && wheel(1, 1) > 0.999);
  assert.equal(wheel(1, 0), 1);
});

test("line and page scrolling use distance units and a large event has a bounded effect", () => {
  near(wheel(1, 3, 1), wheel(1, 48));
  near(wheel(1, 0.1, 2), wheel(1, 80));
  near(wheel(1, -1000), 1.05);
  near(wheel(1.05, 1, 2), 1);
});

test("pinching uses fractional steps and respects the same maximum change", () => {
  const pinch = wheel(1, -1, 0, true);
  assert.ok(pinch > wheel(1, -1) && pinch < 1.01);
  near(wheel(pinch, 1, 0, true), 1);
  near(wheel(1, -200, 0, true), 1.05);
});
