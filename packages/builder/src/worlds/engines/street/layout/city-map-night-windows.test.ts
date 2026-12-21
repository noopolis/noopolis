import { describe, expect, it } from "vitest";
import { cityMap } from "./city-map-data.ts";
import { closestOnSegment, FRONT_REACH, frontsSegment, nightWindowFronts, nightWindowStreets, type Segment } from "./city-map-night-windows.ts";
import { windowRooms } from "./city-map-window-rooms.ts";

describe("nightWindowFronts", () => {
  const map = cityMap("amsterdam"), RED_LIGHT_NAMES = nightWindowStreets(map);
  const fronts = nightWindowFronts(map);
  // Every centre-line segment of a way named after a red-light street, whatever stretch of it.
  const named: Segment[] = map.ways.filter((way) => way.name && RED_LIGHT_NAMES.includes(way.name))
    .flatMap((way) => way.points.slice(1).map((point, i): Segment => [way.points[i]!, point]));

  it("finds the red-light windows of De Wallen", () => {
    expect(fronts.size).toBeGreaterThan(50);
    const streets = new Set<string>();
    for (const [index, edges] of fronts) {
      const ring = map.buildings[index]!.rings[0]!;
      for (const i of edges) {
        const a = ring[i]!, b = ring[(i + 1) % ring.length]!, m: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        for (const way of map.ways)
          if (way.name && RED_LIGHT_NAMES.includes(way.name) && way.points.slice(1).some((p, j) => {
            const c = closestOnSegment(m, [way.points[j]!, p]);
            return Math.hypot(c[0] - m[0], c[1] - m[1]) <= FRONT_REACH;
          })) streets.add(way.name);
      }
    }
    expect(streets).toContain("Oudezijds Achterburgwal");
    expect(streets).toContain("Oudezijds Voorburgwal");
    expect(streets).toContain("Molensteeg");
  });

  it("holds exactly the walls of the mapped rooms, each of a house or shop fronting a named red-light street", () => {
    const walls = new Map<number, Set<number>>();
    for (const room of windowRooms(map)) walls.set(room.building, (walls.get(room.building) ?? new Set<number>()).add(room.edge));
    expect([...fronts].map(([k, v]) => [k, [...v].sort()])).toEqual([...walls].map(([k, v]) => [k, [...v].sort()]));
    for (const [index, edges] of fronts) {
      const building = map.buildings[index]!;
      expect(["house", "shop"]).toContain(building.use);
      const ring = building.rings[0]!;
      for (const i of edges)
        expect(frontsSegment(ring[i]!, ring[(i + 1) % ring.length]!, named, FRONT_REACH * 1.5), `building ${index} edge ${i}`).toBe(true);
    }
  });

  it("is the same every time", () => {
    expect([...nightWindowFronts(map)].map(([k, v]) => [k, [...v]])).toEqual([...fronts].map(([k, v]) => [k, [...v]]));
  });
});
