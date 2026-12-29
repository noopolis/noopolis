import { expect, it } from "vitest";
import { dayTone } from "./city-facades-pack.ts";

it("brings a new front to the light level of the photo fronts and keeps its hue", () => {
  const px = [...Array.from({ length: 60 }, () => [150, 110, 90, 255]), ...Array.from({ length: 40 }, () => [242, 242, 242, 255])].flat();
  const rgba = Uint8Array.from(px), wall = dayTone(rgba);
  expect(wall[0]).toBeGreaterThan(80);
  expect(wall[0]).toBeLessThan(110);
  expect(wall[0] / wall[2]).toBeCloseTo(150 / 90, 1);
  expect(rgba[60 * 4]).toBe(205);
});
