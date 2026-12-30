import { afterEach, expect, it } from "vitest";
import { setRenderLook } from "../../../core/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { rackSpot } from "./city-detail-furniture.ts";
import { DetailIndex } from "./city-detail-index.ts";
import { cityPalette } from "./city-palettes.ts";

afterEach(() => { setRenderLook("current"); });

it("puts no bicycle rack of Tokyo on a carriageway in the detailed look, and moves none in the others", () => {
  const map = cityMap("tokyo")!, index = new DetailIndex(map), d = cityPalette("tokyo").detail;
  const racks = map.furniture.filter(({ kind }) => kind === "bike-rack");
  const inRoad = (at: readonly [number, number]): boolean => { const road = index.nearestRoad(at[0], at[1], 6); return !!road && road.distance < index.groundHalf(road.line, at[0], at[1]); };
  expect(racks.filter(({ at }) => inRoad(at)).length).toBeGreaterThan(0);
  expect(racks.every(({ at }) => rackSpot(index, at, d) === at)).toBe(true);
  setRenderLook("detailed");
  expect(racks.map(({ at }) => rackSpot(index, at, d)).filter(inRoad)).toEqual([]);
});
