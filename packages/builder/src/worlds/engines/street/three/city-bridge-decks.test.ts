import { describe, expect, it } from "vitest";
import { cityMap } from "../layout/city-map-data.ts";
import { projectOnSegment } from "../layout/city-map-plane.ts";
import { insideRings, onBridgeArea, overWater } from "./city-bridge-decks.ts";

describe("bridge decks", () => {
  it("answers over water and on a bridge area as a search of every area would, across the map", () => {
    const map = cityMap("amsterdam"), areas = map.cover.filter((cover) => cover.kind === "bridge");
    const wet = (x: number, z: number): boolean => map.water.some((rings) => insideRings(rings, x, z));
    const deck = (x: number, z: number): boolean => areas.some(({ rings }) => insideRings(rings, x, z)
      && rings.every((ring) => ring.every((a, i) => projectOnSegment([x, z], a, ring[(i + 1) % ring.length]!).distance > .3)));
    const points: [number, number][] = [];
    const [left, right, near, far] = map.bounds;
    for (let x = left; x < right; x += 7.3) for (let z = near; z < far; z += 7.3) points.push([x, z]);
    // Bridge areas are small: sample around each of them too.
    for (const { box: [l, r, n, f] } of areas) for (let k = 0; k < 9; k++) points.push([l + (r - l) * (k % 3 + .5) / 3, n + (f - n) * (Math.floor(k / 3) + .5) / 3]);
    let wetCount = 0, deckCount = 0;
    for (const [x, z] of points) {
      expect(overWater(map, x, z)).toBe(wet(x, z));
      expect(onBridgeArea(map, x, z)).toBe(deck(x, z));
      wetCount += +wet(x, z); deckCount += +deck(x, z);
    }
    expect(wetCount).toBeGreaterThan(100);
    expect(deckCount).toBeGreaterThan(10);
  });
});
