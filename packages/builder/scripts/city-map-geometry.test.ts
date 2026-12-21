import { describe, expect, it } from "vitest";
import { clipLine, clipPolygonPieces, isConvex, signedArea, type P } from "./city-map-geometry.ts";

const rect = (x0: number, z0: number, x1: number, z1: number): P[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];

// A U-shaped concave outline open at the top (+z): two vertical arms [0..2, 0..10] and [8..10, 0..10] joined by [0..10, 0..2].
const uShape: P[] = [[0, 0], [10, 0], [10, 10], [8, 10], [8, 2], [2, 2], [2, 10], [0, 10]];

describe("city-map-geometry concave clipping", () => {
  it("distinguishes convex and concave outlines", () => {
    expect(isConvex(rect(0, 0, 10, 10))).toBe(true);
    expect(isConvex(uShape)).toBe(false);
  });

  it("clips a bar across a U-shaped outline into two separate pieces with exact areas", () => {
    const bar = rect(-2, 5, 12, 7);
    const pieces = clipPolygonPieces(bar, uShape);
    expect(pieces).toHaveLength(2);
    const areas = pieces.map((p) => Math.abs(signedArea(p))).sort((a, b) => a - b);
    expect(areas[0]).toBeCloseTo(4, 3);
    expect(areas[1]).toBeCloseTo(4, 3);
  });

  it("keeps a polygon wholly inside a concave outline intact and drops disjoint ones", () => {
    const inside = rect(0.5, 0.5, 1.5, 1.5);
    const notch = rect(3, 5, 7, 9);
    expect(clipPolygonPieces(inside, uShape)).toHaveLength(1);
    expect(Math.abs(signedArea(clipPolygonPieces(inside, uShape)[0]!))).toBeCloseTo(1, 3);
    expect(clipPolygonPieces(notch, uShape)).toHaveLength(0);
  });

  it("drops a piece a self-crossing ring leaves larger than its own box, in convex and concave outlines", () => {
    const square = rect(0.5, 0.5, 1.5, 1.5), twice = [...square, ...square];
    expect(clipPolygonPieces(square, uShape)).toHaveLength(1);
    expect(clipPolygonPieces(twice, uShape)).toHaveLength(0);
    expect(clipPolygonPieces(twice, rect(0, 0, 10, 10))).toHaveLength(0);
  });

  it("clips a polyline across a U-shaped outline into two separate runs", () => {
    const runs = clipLine([[-1, 6], [11, 6]], uShape);
    expect(runs).toHaveLength(2);
    expect(runs[0]![0]![0]).toBeCloseTo(0, 3);
    expect(runs[0]![1]![0]).toBeCloseTo(2, 3);
    expect(runs[1]![0]![0]).toBeCloseTo(8, 3);
    expect(runs[1]![1]![0]).toBeCloseTo(10, 3);
  });
});
