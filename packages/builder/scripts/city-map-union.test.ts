import { describe, expect, test } from "vitest";
import { ringArea, simplifyRing, unionTouching, type Ring } from "./city-map-union.ts";

const box = (x0: number, y0: number, x1: number, y1: number): Ring => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const sorted = (ring: Ring): string[] => ring.map((p) => p.join(",")).sort();

describe("unionTouching", () => {
  test("joins two volumes of a lot that share a wall into one outline", () => {
    const [piece, ...rest] = unionTouching([box(0, 0, 4, 10), box(0, 10, 4, 25)], 0.01);
    expect(rest).toEqual([]);
    expect(sorted(piece!.outer)).toEqual(sorted(box(0, 0, 4, 25)));
    expect(ringArea(piece!.outer)).toBeCloseTo(100);
  });

  test("splits an edge at a neighbour's corner lying on it (a T junction)", () => {
    // A front volume as wide as the lot and two back rooms side by side behind it.
    const pieces = unionTouching([box(0, 0, 8, 6), box(0, 6, 4, 12), box(4, 6, 8, 12)], 0.01);
    expect(pieces).toHaveLength(1);
    expect(ringArea(pieces[0]!.outer)).toBeCloseTo(96);
    expect(pieces[0]!.outer).toHaveLength(4);
  });

  test("keeps a patio closed on all sides as a hole and pieces that do not touch apart", () => {
    const ring = [box(0, 0, 10, 2), box(0, 8, 10, 10), box(0, 2, 2, 8), box(8, 2, 10, 8)];
    const [court, ...rest] = unionTouching(ring, 0.01);
    expect(rest).toEqual([]);
    expect(court!.holes).toHaveLength(1);
    expect(ringArea(court!.holes[0]!)).toBeCloseTo(-36);
    expect(unionTouching([box(0, 0, 1, 1), box(3, 0, 4, 1)], 0.01)).toHaveLength(2);
  });

  test("takes rings in either winding", () => {
    const pieces = unionTouching([box(0, 0, 2, 2), [...box(2, 0, 4, 2)].reverse()], 0.01);
    expect(pieces).toHaveLength(1);
    expect(ringArea(pieces[0]!.outer)).toBeCloseTo(8);
  });
});

test("simplifyRing drops repeated and straight-through points", () => {
  expect(simplifyRing([[0, 0], [2, 0], [2, 0], [4, 0], [4, 4], [0, 4]], 0.01)).toEqual([[0, 0], [4, 0], [4, 4], [0, 4]]);
});
