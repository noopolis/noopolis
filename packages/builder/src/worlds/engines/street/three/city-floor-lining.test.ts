import { expect, test } from "vitest";
import type { WorldFloor } from "../../../shared/layout/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { floorLining } from "./city-floor-lining.ts";

test("the ceiling and shared wall face the room, leaving the other three sides uncovered", () => {
  const floor = { index: 0, base: .3, ceiling: 2, frame: { x: 0, z: 0, yaw: 0,
    rings: [[[0, 0], [2, 0], [2, 3], [0, 3]]] } } as unknown as WorldFloor;
  const map = { buildingsNear: () => [{ top: 3, rings: [[[2, 0], [4, 0], [4, 3], [2, 3]]] }] } as unknown as CityMap;
  const lining = floorLining(floor, map)!;
  expect(lining.faces).toHaveLength(3);
  const wall = lining.faces.find(face => face.points.length === 4)!;
  for (const p of wall.points) expect(p[0]).toBeCloseTo(1.975);
  expect(floorLining(floor, map)).toBe(lining);
});
