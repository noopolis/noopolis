import { afterEach, expect, it } from "vitest";
import { setRenderLook } from "../../../core/index.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { SidewalkObstacles } from "../layout/city-map-sidewalk-obstacles.ts";
import { crossingFrame } from "./city-detail-crossings.ts";
import { rackSpot } from "./city-detail-furniture.ts";
import { DetailIndex } from "./city-detail-index.ts";
import { seedAt } from "./city-detail-parts.ts";
import { cityPalette } from "./city-palettes.ts";

afterEach(() => { setRenderLook("current"); });

it("stands every bicycle rack of Tokyo clear of roads, crossings and houses in the detailed look, and moves none in the others", () => {
  const map = cityMap("tokyo")!, index = new DetailIndex(map), d = cityPalette("tokyo").detail, houses = new SidewalkObstacles([], map);
  const crossings = map.furniture.filter(({ kind }) => kind === "crossing").flatMap(({ at }) => crossingFrame(index, at, 0.85) ?? []);
  const wrong = ([x, z]: Point2): string[] => {
    const road = index.nearestRoad(x, z, 6);
    return [
      ...(road && road.distance < index.groundHalf(road.line, x, z) ? ["road"] : []), ...(houses.inBuilding(x, z) ? ["house"] : []),
      ...(crossings.some(({ centre: [a, b], along: [c, s], half, halfLen }) => Math.abs((x - a) * c + (z - b) * s) <= halfLen && Math.abs((x - a) * s - (z - b) * c) <= half) ? ["crossing"] : []),
    ];
  };
  const racks = map.furniture.filter(({ kind }) => kind === "bike-rack").map(({ at }) => {
    const seed = seedAt(at[0], at[1], 17), way = index.nearest(at[0], at[1], 6, (items) => items.ways, index.wayLines);
    return { at, seed, yaw: way ? Math.atan2(way.along[1], way.along[0]) : (seed % 628) / 100 };
  });
  const spot = ({ at, yaw, seed }: (typeof racks)[number]): Point2 | null => rackSpot(index, at, yaw, seed, d);
  // Every hoop of a rack, and both ends of the bicycles at it.
  const faults = (rack: (typeof racks)[number], [x, z]: Point2): string[] => {
    const hoops = 3 + rack.seed % 3, c = Math.cos(rack.yaw), s = Math.sin(rack.yaw);
    return Array.from({ length: hoops }, (_, k) => (k - (hoops - 1) / 2) * 0.36).flatMap((u) => [-0.36, -0.16, 0, 0.16, 0.36].flatMap((v) => wrong([x + c * u - s * v, z + s * u + c * v])));
  };
  expect(new Set(racks.flatMap((rack) => faults(rack, rack.at)))).toEqual(new Set(["road", "house"]));
  expect(racks.every((rack) => spot(rack) === rack.at)).toBe(true);
  setRenderLook("detailed");
  const stood = racks.flatMap((rack) => { const at = spot(rack); return at ? [{ rack, at }] : []; });
  expect(stood.length).toBeGreaterThan(racks.length * 0.9);
  expect(stood.flatMap(({ rack, at }) => faults(rack, at))).toEqual([]);
  expect(Math.max(...stood.map(({ rack, at }) => Math.hypot(at[0] - rack.at[0], at[1] - rack.at[1]) * 2.4))).toBeLessThan(5.5);
});
