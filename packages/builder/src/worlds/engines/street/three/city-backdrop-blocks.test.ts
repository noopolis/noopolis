import { describe, expect, it } from "vitest";
import { footprintOverlap } from "../../../shared/layout/footprint-overlap.ts";
import type { MapBuilding } from "../layout/city-map-buildings.ts";
import { blockRings } from "./city-backdrop-blocks.ts";

const building = (index: number, rings: MapBuilding["rings"]): MapBuilding => {
  const outer = rings[0] ?? [];
  let l = Infinity, r = -Infinity, n = Infinity, f = -Infinity;
  for (const [x, z] of outer) [l, r, n, f] = [Math.min(l, x), Math.max(r, x), Math.min(n, z), Math.max(f, z)];
  return { index, rings, use: "house", roof: "unknown", top: 6, base: 0, year: 0, centre: [(l + r) / 2, (n + f) / 2], box: [l, r, n, f] };
};

describe("blockRings", () => {
  it("never expands an L-shaped footprint into an adjacent neighbour", () => {
    // Two interlocking footprints whose enclosing rectangles overlap by 16 sq units (each fills 84% of its box).
    const a = building(0, [[[0, 0], [10, 0], [10, 6], [6, 6], [6, 10], [0, 10]]]);
    const b = building(1, [[[6, 6], [10, 6], [10, 10], [6, 10]]]);
    expect(footprintOverlap(a.rings, b.rings)).toBe(0);
    expect(footprintOverlap(blockRings(a), blockRings(b))).toBe(0);
  });

  it("keeps courtyard holes open so inner buildings are not overlapped", () => {
    const outer = building(0, [
      [[0, 0], [20, 0], [20, 20], [0, 20]],
      [[5, 5], [5, 15], [15, 15], [15, 5]],
    ]);
    const inner = building(1, [[[7, 7], [13, 7], [13, 13], [7, 13]]]);
    expect(blockRings(outer).length).toBe(2);
    expect(footprintOverlap(blockRings(outer), blockRings(inner))).toBe(0);
  });

  it("cuts small convex bevels inward without dropping reflex corners outward", () => {
    // A rectangle with a small convex chamfer at (10, 0.3)-(9.7, 0) and a shallow reflex notch at (5, 9.7).
    const b = building(0, [[[0, 0], [9.7, 0], [10, 0.3], [10, 10], [5.4, 10], [5, 9.7], [4.6, 10], [0, 10]]]);
    const neighbour = building(1, [[[4.6, 10], [5, 9.7], [5.4, 10], [5.4, 14], [4.6, 14]]]);
    const simplified = blockRings(b);
    expect(simplified[0]!.length).toBeLessThan(b.rings[0]!.length);
    expect(footprintOverlap(simplified, neighbour.rings)).toBe(0);
  });

  it("leaves pinched rings with duplicate vertices untouched", () => {
    const pinched = building(0, [[[0, 0], [10, 0], [10, 10], [5, 5], [10, 10], [0, 10]]]);
    expect(blockRings(pinched)[0]).toEqual(pinched.rings[0]);
  });
});
