import { expect, it } from "vitest";
import { outlineStrength } from "./city-wall-contours.ts";

const floor = [[0, 0, 0], [20, 0, 0], [20, 0, 10], [0, 0, 10]];
const view = (scale: number) => ({ w: 1440, h: 900, project: ([x = 0, , z = 0]: readonly number[]) => ({ x: x * scale, y: z * scale, depth: 0 }) });

it("draws the outline of a floor that is whole in the picture and leaves it out of a close view of a room", () => {
  expect(outlineStrength(view(30), floor)).toBe(1);
  expect(outlineStrength(view(72), floor)).toBe(1);
  expect(outlineStrength(view(80), floor)).toBeGreaterThan(0);
  expect(outlineStrength(view(80), floor)).toBeLessThan(1);
  expect(outlineStrength(view(94), floor)).toBe(0);
  expect(outlineStrength(view(300), floor)).toBe(0);
});
