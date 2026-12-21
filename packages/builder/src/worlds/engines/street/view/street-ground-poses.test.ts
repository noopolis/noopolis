import { expect, test } from "vitest";
import { cityMap } from "../layout/city-map-data.ts";
import { inFootprint } from "../../../shared/layout/index.ts";
import { nearestOnRing } from "../layout/city-map-plane.ts";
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
