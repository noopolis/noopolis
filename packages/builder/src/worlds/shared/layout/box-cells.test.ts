import { describe, expect, it } from "vitest";
import { boxCells } from "./box-cells.ts";
import { ringHolds } from "./footprint-geometry.ts";
import type { Point2 } from "./index.ts";

// A small fixed random sequence, so the test is the same on every run.
function random(seed: number): () => number {
  return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

describe("boxCells", () => {
  it("hands every item whose box holds a point to that point, negative coordinates and huge boxes included", () => {
    const next = random(7), boxes = Array.from({ length: 300 }, () => {
      const l = next() * 400 - 200, n = next() * 400 - 200, w = next() < 0.05 ? 500 : next() * 30;
      return [l, l + w, n, n + next() * 30] as const;
    });
    const near = boxCells(boxes, (box) => box, 16);
    for (let k = 0; k < 4000; k++) {
      const x = next() * 500 - 250, z = next() * 500 - 250;
      const holders = boxes.filter(([l, r, n, f]) => x >= l && x <= r && z >= n && z <= f);
      const found = near(x, z);
      expect(holders.every((box) => found.includes(box))).toBe(true);
      expect(found.length).toBeLessThan(boxes.length);
    }
  });
});

describe("ringHolds", () => {
  it("answers a long ring's banded test as the plain even-odd test does", () => {
    const next = random(3), ring: Point2[] = Array.from({ length: 200 }, (_, i) => {
      const a = (i / 200) * Math.PI * 2, r = 50 + next() * 40;
      return [Math.cos(a) * r, Math.sin(a) * r];
    });
    const plain = (x: number, z: number): boolean => {
      let hit = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[i]!, b = ring[j]!;
        if ((a[1] > z) !== (b[1] > z) && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) hit = !hit;
      }
      return hit;
    };
    for (let k = 0; k < 5000; k++) {
      const x = next() * 220 - 110, z = next() * 220 - 110;
      expect(ringHolds(ring, x, z)).toBe(plain(x, z));
    }
  });
});
