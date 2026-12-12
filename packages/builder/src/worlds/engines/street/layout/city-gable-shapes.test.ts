import { describe, expect, it } from "vitest";
import { gableOutline, gableShape, overRoof, type GableShape } from "./city-gable-shapes.ts";
import type { Point2 } from "./street-path-types.ts";

const SHAPES: GableShape[] = ["step", "spout", "neck", "bell"];
const quadArea = (q: readonly Point2[]): number => Math.abs(q.reduce((s, p, i) => { const r = q[(i + 1) % q.length]!; return s + p[0] * r[1] - r[0] * p[1]; }, 0)) / 2;

describe("period gables", () => {
  it("dates each shape: steps and spouts early, necks and bells after, none once the cornice came in", () => {
    const shapes = (year: number, use = "house"): Set<GableShape | undefined> => new Set(Array.from({ length: 8 }, (_, seed) => gableShape(year, use, seed, 3)));
    expect(shapes(1620)).toEqual(new Set(["spout", "step"]));
    expect(shapes(1700)).toEqual(new Set(["neck", "bell"]));
    expect(shapes(1650)).toEqual(new Set(["spout", "step", "neck"]));
    expect(shapes(1720, "works")).toEqual(new Set(["spout"]));
    for (const year of [0, 1005, 1800, 1930]) expect(shapes(year)).toEqual(new Set([undefined]));
    expect(gableShape(1700, "house", 0, 7)).toBeUndefined();
  });

  it("draws each outline from eave to eave, never turning back along the wall, over the ridge and symmetric", () => {
    for (const shape of SHAPES) {
      const outline = gableOutline(shape, 3, 2);
      expect(outline[0]).toEqual([0, 0]);
      expect(outline[outline.length - 1]![0]).toBeCloseTo(3);
      expect(outline[outline.length - 1]![1]).toBeCloseTo(0);
      outline.forEach((p, i) => { if (i) expect(p[0]).toBeGreaterThanOrEqual(outline[i - 1]![0] - 1e-9); });
      expect(Math.max(...outline.map((p) => p[1]))).toBeGreaterThan(2);
      for (const [u, v] of outline) expect(outline.some(([w, h]) => Math.abs(w - (3 - u)) < 1e-9 && Math.abs(h - v) < 1e-9)).toBe(true);
    }
  });

  it("stands only over the roof line, from it up to the outline", () => {
    const roof: Point2[] = [[0, 0], [1.5, 2], [3, 0]];
    for (const shape of SHAPES) {
      const quads = overRoof(gableOutline(shape, 3, 2), roof);
      expect(quads.reduce((s, q) => s + quadArea(q), 0)).toBeGreaterThan(0.1);
      for (const [p, q, r, s] of quads) {
        expect(s[1]).toBeGreaterThanOrEqual(p[1] - 1e-9);
        expect(r[1]).toBeGreaterThanOrEqual(q[1] - 1e-9);
      }
    }
    expect(overRoof(roof, roof)).toEqual([]);
  });
});
