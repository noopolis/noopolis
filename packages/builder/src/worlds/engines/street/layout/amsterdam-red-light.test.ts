import { describe, expect, it } from "vitest";
import { amsterdamMap } from "./amsterdam-map-data.ts";
import { closestOnSegment, FRONT_REACH, RED_LIGHT_NAMES, redLightFronts, type Segment } from "./amsterdam-red-light.ts";

describe("redLightFronts", () => {
  const map = amsterdamMap();
  const fronts = redLightFronts(map);
  // Every centre-line segment of a way named after a red-light street, whatever stretch of it.
  const named: Segment[] = map.ways.filter((way) => way.name && RED_LIGHT_NAMES.includes(way.name))
    .flatMap((way) => way.points.slice(1).map((point, i): Segment => [way.points[i]!, point]));

  it("finds the red-light windows of De Wallen and the Singel", () => {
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
    expect(streets).toContain("Singel");
  });

  it("holds only houses and shops whose edges front a named red-light street", () => {
    for (const [index, edges] of fronts) {
      const building = map.buildings[index]!;
      expect(["house", "shop"]).toContain(building.use);
      const ring = building.rings[0]!;
      for (const i of edges) {
        const a = ring[i]!, b = ring[(i + 1) % ring.length]!, m: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const near = named.some((segment) => {
          const c = closestOnSegment(m, segment);
          return Math.hypot(c[0] - m[0], c[1] - m[1]) <= FRONT_REACH;
        });
        expect(near, `building ${index} edge ${i}`).toBe(true);
      }
    }
  });

  it("is the same every time", () => {
    expect([...redLightFronts(map)].map(([k, v]) => [k, [...v]])).toEqual([...fronts].map(([k, v]) => [k, [...v]]));
  });
});
