import { describe, expect, it } from "vitest";
import { cityMap } from "../layout/city-map-data.ts";
import { GROUND_Y, WALK_Y } from "../layout/city-map-levels.ts";
import { cityMonuments } from "../layout/city-streetscape.ts";
import { streetDetailCeiling } from "./city-backdrop.ts";
import { hasBerlinPavement, litfassSpots, metroEntranceSpots } from "./city-berlin-detail.ts";
import { cityDetail } from "./city-detail.ts";
import { DetailIndex, TILE, tileGrid } from "./city-detail-index.ts";

describe("Berlin's pavement", () => {
  const map = cityMap("berlin"), index = new DetailIndex(map), grid = tileGrid(map.bounds);
  const keys = Array.from({ length: grid.columns * grid.rows }, (_, key) => [key % grid.columns, Math.floor(key / grid.columns)] as const);
  const columns = keys.flatMap(([c, r]) => litfassSpots(index, index.items(c, r)));
  const entrances = keys.flatMap(([c, r]) => metroEntranceSpots(index, index.items(c, r)));
  const clear = ([x, z]: readonly [number, number]): boolean => !index.inBuilding(x, z) && !index.onCarriageway(x, z, 0.3);

  it("is Berlin's alone", () => {
    expect(hasBerlinPavement("berlin")).toBe(true);
    expect(hasBerlinPavement("amsterdam")).toBe(false);
  });

  it("stands Litfass columns on street corners, on the pavement, apart", () => {
    expect(columns.length).toBeGreaterThan(40);
    expect(columns.every(clear)).toBe(true);
    for (const [i, [x, z]] of columns.entries())
      for (const [ox, oz] of columns.slice(i + 1)) expect(Math.hypot(x - ox, z - oz)).toBeGreaterThan(1);
  });

  it("opens a U-Bahn entrance on the pavement by every metro station with a street or square over it", () => {
    const stations = map.stops.filter((s) => s.kind === "metro" && index.nearest(s.at[0], s.at[1], 14, (it) => it.ways, index.wayLines));
    expect(stations.map((s) => s.name)).toContain("Alexanderplatz");
    expect(stations.length).toBeGreaterThan(10);
    for (const s of stations) expect(entrances.some(({ at }) => Math.hypot(at[0] - s.at[0], at[1] - s.at[1]) < 20)).toBe(true);
    expect(entrances.every(({ at }) => clear(at))).toBe(true);
  });

  it("draws the Neptunbrunnen on the Rathausforum, about 10 m tall and under the detail's ceiling", () => {
    const [fountain] = cityMonuments("berlin");
    expect(fountain?.id).toBe("neptunbrunnen");
    const [x, z] = fountain!.at;
    // Between the Marienkirche and the Rotes Rathaus.
    expect(x).toBeGreaterThan(220);
    expect(x).toBeLessThan(260);
    expect(z).toBeGreaterThan(-60);
    expect(z).toBeLessThan(-20);
    const detail = cityDetail(() => index, streetDetailCeiling(map)), [left, , near] = map.bounds;
    const column = Math.floor((x - left) / TILE), row = Math.floor((z - near) / TILE);
    const top = (c: number, r: number): number => {
      const flats = detail.build(c, r).flats;
      let high = -Infinity;
      for (let i = 1; i < flats.length; i += 6) high = Math.max(high, flats[i]!);
      return high;
    };
    expect((top(column, row) - WALK_Y) * 2.4).toBeGreaterThan(9);
    expect(detail.ceiling).toBeGreaterThan(GROUND_Y + 10 / 2.4);
  });
});
