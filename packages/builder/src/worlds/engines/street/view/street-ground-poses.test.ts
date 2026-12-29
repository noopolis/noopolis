import { expect, test } from "vitest";
import { pinLook } from "../../../core/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { inFootprint } from "../../../shared/layout/index.ts";
import { nearestOnRing } from "../layout/city-map-plane.ts";
import { STONE_MODELS } from "../three/berlin-stone-models.ts";
import type { StreetPose } from "../three/street-movement.ts";
import { groundStreetPoses } from "./street-ground-poses.ts";

test("the recorded Jordaan corner clears the walker’s shoulders and preserves indoor positions", () => {
  const map = cityMap("amsterdam");
  const at = [-245.89334521433435, .33, -155.7020965930164];
  const outside: StreetPose = { id: "bas", mode: "walk", moving: true, at };
  const indoor = { ...outside, id: "inside", inside: { id: "house" } };
  const house = map.buildings[10239]!;
  expect(inFootprint([at[0]!, at[2]!], house.rings)).toBe(true);
  groundStreetPoses([outside, indoor], map);
  const point: [number, number] = [outside.at![0]!, outside.at![2]!];
  expect(inFootprint(point, house.rings)).toBe(false);
  expect(nearestOnRing(point, house.rings[0]!).distance).toBeCloseTo(.43);
  expect(indoor.at).toBe(at);
});

test("whoever climbs to the Konzerthaus stands on its stairs and its porch in the Detailed look", () => {
  const map = cityMap("berlin"), { at: [x, z], yaw } = STONE_MODELS.find(({ owner }) => owner === "konzerthaus-berlin")!;
  const walker = (metres: number): StreetPose => ({ id: "ada", mode: "walk", moving: true, at: [x + metres / 2.4 * Math.cos(yaw), .33, z + metres / 2.4 * Math.sin(yaw)] });
  const heights = (): number[] => {
    const poses = [29.6, 34, 44].map(walker);
    groundStreetPoses(poses, map);
    return poses.map(({ at }) => (at![1]! - .33) * 2.4);
  };
  pinLook("detailed");
  const [porch, stairs, square] = heights();
  pinLook("current");
  const plain = heights();
  pinLook(null);
  expect(porch).toBeCloseTo(4.7, 1);
  expect(stairs).toBeGreaterThan(2);
  expect(stairs).toBeLessThan(3);
  expect(square).toBeCloseTo(0);
  expect(plain.every((height) => Math.abs(height) < 1e-9)).toBe(true);
});
