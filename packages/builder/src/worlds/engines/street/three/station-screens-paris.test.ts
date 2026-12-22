import { afterEach, expect, it } from "vitest";
import { pinLook } from "../../../core/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { cityStationScreenInstances } from "./station-screens-cities.ts";
import { clearStationScreenCaches } from "./station-screens-kit.ts";

afterEach(() => { pinLook(null); clearStationScreenCaches(); });

// The width and depth of every live board of Paris, in metres.
function boardSizes(): Set<string> {
  const boards = cityStationScreenInstances({ cityId: "paris", map: cityMap("paris"), services: undefined, vehicles: [], scenery: [],
    renderTick: 100, tickSeconds: 15, simSecondsOfDay: 12 * 3600 });
  expect(boards.length).toBeGreaterThan(10);
  return new Set(boards.map(({ mesh }) => {
    const points = mesh.faces.flatMap((f) => f.points), span = (k: number): string => {
      const v = points.map((p) => p[k]!);
      return (Math.max(...v) - Math.min(...v)).toFixed(2);
    };
    return `${span(0)}x${span(2)}`;
  }));
}

it("hangs the smaller, deeper board in the Detailed look only", () => {
  pinLook("current");
  const plain = boardSizes();
  pinLook("pixel");
  expect(boardSizes()).toEqual(plain);
  pinLook("detailed");
  const detailed = boardSizes(), has = (sizes: Set<string>, width: string): boolean => [...sizes].some((size) => size.startsWith(width));
  expect([has(plain, "1.18x"), has(plain, "1.08x")]).toEqual([true, false]);
  expect([has(detailed, "1.18x"), has(detailed, "1.08x")]).toEqual([false, true]);
});
