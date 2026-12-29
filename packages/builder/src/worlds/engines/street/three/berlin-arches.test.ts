import { beforeAll, describe, expect, it } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import { loadCityRoofFaces } from "#city-maps";
import type { Point2 } from "../../../shared/layout/index.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { cityMap, type CityMap } from "../layout/city-map-data.ts";
import { wallBay } from "../layout/facade-bays.ts";
import { withRealRoofs } from "../layout/city-map-real-roofs.ts";
import { SHADER_GRID, shaderHeight } from "../layout/surveyed-fronts.ts";
import { drawPassageArches, mouthOf } from "./city-backdrop-arch.ts";
import { shellOf } from "./city-backdrop-buildings.ts";
import type { FacadeSink } from "./city-backdrop-sink.ts";

let map: CityMap, roofed: CityMap;
beforeAll(async () => {
  map = cityMap("berlin");
  roofed = withRealRoofs(map, await loadCityRoofFaces("berlin"));
});

describe("the passages over Oberwallstrasse and the bridge over Französische Strasse", () => {
  it("have the arches of the photos: a round one in the north, a wide flat one in the south", () => {
    const [north, south] = [5033, 5039].map((i) => roofed.buildings[i]!.arch!), m = (n: number): number => Math.round(n * CITY_UNIT * 10) / 10;
    expect([m(north!.width), m(north!.crown), m(south!.width), m(south!.crown)]).toEqual([5, 4.8, 6.6, 5.4]);
    expect(north!.crown - north!.spring).toBeCloseTo(north!.width / 2, 1);
    expect(south!.crown - south!.spring).toBeLessThan(south!.width / 4);
    // The bridge is a stone arch over the whole street with a gallery on it, not a slab.
    const bridge = roofed.buildings[369]!;
    expect([m(bridge.arch!.width), m(bridge.arch!.crown), m(bridge.base), m(bridge.top)]).toEqual([19.2, 11.6, 12.2, 17.7]);
    expect(map.buildings.some((b) => b.arch)).toBe(false);
  });

  it("close both mouths of the passage beside the arch, and nothing in the opening", () => {
    for (const i of [369, 5033, 5039]) {
      const house = roofed.buildings[i]!, arch = house.arch!, shell = shellOf(house, house, "berlin"), points: [number, number, number][] = [];
      drawPassageArches({ vertex: (x: number, y: number, z: number) => points.push([x, y, z]) } as unknown as FacadeSink, shell, arch);
      for (const mouth of arch.mouths) {
        const { a, b, length, middle } = mouthOf(house.rings[0]!, mouth)!, u = [(b[0] - a[0]) / length, (b[1] - a[1]) / length] as const;
        const face = points.filter(([x, , z]) => Math.abs((x - a[0]) * u[1] - (z - a[1]) * u[0]) < 1e-3).map(([x, y, z]) => [(x - a[0]) * u[0] + (z - a[1]) * u[1] - middle, y] as const);
        const along = face.map(([s]) => s + middle);
        expect(Math.min(...along), String(i)).toBeCloseTo(0, 3);
        expect(Math.max(...along), String(i)).toBeCloseTo(length, 3);
        expect(length).toBeGreaterThan(arch.width);
        const free = face.filter(([s, y]) => Math.abs(s) < arch.width / 2 - 0.01 && y < GROUND_Y + arch.spring + (arch.crown - arch.spring) * Math.sqrt(1 - (2 * s / arch.width) ** 2) - 0.01);
        expect(free, String(i)).toEqual([]);
        // Up to the foot of the house over it, with no gap.
        expect(Math.max(...face.map(([, y]) => y))).toBeCloseTo(shell.floor, 5);
      }
      expect(house.base).toBeGreaterThan(arch.crown);
    }
  });

  it("carry only upper floors under a flat roof: no door opens in the air", () => {
    for (const i of [369, 5033, 5039]) {
      const house = roofed.buildings[i]!, { floor, grid } = shellOf(house, house, "berlin");
      expect([house.roof, house.roofModel, grid?.ground], String(i)).toEqual(["flat", undefined, 0]);
      expect(floor).toBeCloseTo(GROUND_Y + house.base, 5);
      expect(shaderHeight(grid, 0)).toBe(SHADER_GRID.ground);
    }
    // Three windows in one row over the whole front, as in the photos.
    for (const i of [5033, 5039]) {
      const house = roofed.buildings[i]!, { length } = mouthOf(house.rings[0]!, house.arch!.mouths[0]!)!;
      expect(house.rings[0], String(i)).toHaveLength(4);
      expect(length / wallBay(1, length, 100, house.grid!.bay)).toBeCloseTo(3, 6);
    }
  });

  it("stay flat where the photo shows a flat bridge: the footbridge high over Dorotheenstrasse", () => {
    const house = roofed.buildings[4497]!, points: number[] = [], m = (n: number): number => Math.round(n * CITY_UNIT * 10) / 10;
    expect([m(house.base), m(house.top)]).toEqual([15.6, 18.7]);
    drawPassageArches({ vertex: (x: number) => points.push(x) } as unknown as FacadeSink, shellOf(house, house, "berlin"), house.arch!);
    expect(points).toEqual([]);
  });

  it("lie on a front in one line, not on a corner or away from the house", () => {
    const ring: Point2[] = [[0, 0], [4, 0], [9, 0], [9, 3], [0, 3]];
    expect(mouthOf(ring, [4.5, 0.05])).toMatchObject({ a: [0, 0], b: [9, 0], length: 9, middle: 4.5 });
    expect(mouthOf(ring, [4.5, 3])?.middle).toBeCloseTo(4.5, 6);
    expect(mouthOf(ring, [4.5, 1.5])).toBeUndefined();
  });
});
