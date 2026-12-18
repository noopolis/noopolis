import { test, expect } from "vitest";
import { trackpadMotion } from "./orbit-input.ts";

test("two-finger pans work on both axes while pinch and wheel notches zoom", () => {
  const swipe = { deltaMode: 0, deltaX: 48, deltaY: 0, ctrlKey: false };
  expect(trackpadMotion(swipe)).toBe(true);
  expect(trackpadMotion({ ...swipe, deltaX: 0, deltaY: -23 })).toBe(true);
  expect(trackpadMotion({ ...swipe, ctrlKey: true })).toBe(false);
  expect(trackpadMotion({ ...swipe, deltaX: 0, deltaY: 40, wheelDeltaY: -120 })).toBe(false);
  expect(trackpadMotion({ ...swipe, deltaMode: 1 })).toBe(false);
});
