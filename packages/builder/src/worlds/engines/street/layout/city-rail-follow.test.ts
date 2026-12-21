import { describe, expect, it } from "vitest";
import type { CityMap } from "./city-map-data.ts";
import { railFollower } from "./city-rail-follow.ts";

// A tram rail turning through a quarter circle of radius 12 units, with a second track 1.25 units outside it.
const arc = (radius: number): [number, number][] =>
  Array.from({ length: 41 }, (_, i): [number, number] => [radius * Math.sin(i / 40 * Math.PI / 2), radius - radius * Math.cos(i / 40 * Math.PI / 2)]);
const map = { rails: [
  { kind: "tram", flags: 0, points: [[-30, 0], [0, 0], ...arc(12).slice(1)] },
  { kind: "tram", flags: 0, points: [[-30, -1.25], [0, -1.25], ...arc(13.25).map(([x, z]): [number, number] => [x, z - 1.25]).slice(1)] },
] } as unknown as CityMap;

const offRail = (x: number, z: number): number => x < 0 ? Math.abs(z) : Math.abs(Math.hypot(x, z - 12) - 12);

describe("rail follower", () => {
  it("keeps to its own track round a curve", () => {
    const rails = railFollower(map, "tram");
    // From the straight, 20 units on into the curve and back out of it.
    const ahead = rails.walk(-5, 0, 1, 0, 20);
    expect(offRail(ahead.x, ahead.z)).toBeLessThan(.02);
    expect(Math.atan2(ahead.dz, ahead.dx)).toBeGreaterThan(.8);
    const back = rails.walk(ahead.x, ahead.z, ahead.dx, ahead.dz, -20);
    expect(Math.hypot(back.x + 5, back.z)).toBeLessThan(.1);
    expect(back.dx).toBeCloseTo(1, 2);
  });

  it("goes straight on where no rail runs", () => {
    const end = railFollower(map, "rail").walk(0, 5, 1, 0, 10);
    expect(end.x).toBeCloseTo(10, 6);
    expect(end.z).toBeCloseTo(5, 6);
  });
});
