import { expect, test } from "vitest";
import { Face } from "./face.ts";

test("the jaw can take a bite without a voice, and releases on a seek", () => {
  const face = new Face(42);
  const rest = { seconds: 1, blink: false, asleep: false, talk: 0, busy: false, look: undefined };
  face.update({ ...rest, bite: .62 });
  expect(face.weights.jawOpen).toBeCloseTo(.62);
  expect(face.weights.lowerLipDown).toBeGreaterThan(0);
  face.update(rest);
  expect(face.weights.jawOpen).toBe(0);
});
