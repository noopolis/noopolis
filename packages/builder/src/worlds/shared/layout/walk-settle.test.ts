import { describe, expect, it } from "vitest";
import { settledStep, settledWalk } from "./walk-settle.ts";
import { walkStrideLength } from "./walk-gait.ts";

describe("settledWalk", () => {
  const scale = .7093, length = 2.4;
  const sample = (start: boolean, end: boolean) => {
    const walk = settledWalk(length, scale, start, end), points = [];
    for (let i = 0; i <= 600; i++) points.push(settledStep(walk, walk.total * i / 600, scale));
    return { walk, points };
  };

  it("ends on the still pose before a seat and starts from it after one", () => {
    const { points } = sample(true, true), first = points[0]!, last = points.at(-1)!;
    expect(first.distance).toBe(0);
    expect(last.distance).toBeCloseTo(length, 9);
    for (const p of [first, last]) { expect(Math.abs(p.step)).toBeLessThan(1e-9); expect(Math.abs(p.passing)).toBeLessThan(1e-9) }
  });

  it("moves forward without jumps and keeps full swing between the eased ends", () => {
    const { walk, points } = sample(true, true), stride = walkStrideLength(scale);
    expect(walk.ease).toBeCloseTo(Math.min(stride / 2, length / 2), 9);
    let previous = points[0]!;
    for (const p of points.slice(1)) {
      expect(p.distance).toBeGreaterThanOrEqual(previous.distance - 1e-12);
      expect(p.distance - previous.distance).toBeLessThanOrEqual(walk.total / 600 + 1e-9);
      expect(Math.abs(p.step - previous.step)).toBeLessThan(.2);
      previous = p;
    }
    const middle = settledStep(walk, walk.total / 2, scale);
    expect(Math.hypot(middle.step, middle.passing)).toBeCloseTo(1, 9);
  });

  it("leaves an unseated walk as it was", () => {
    const walk = settledWalk(length, scale, false, false);
    expect(walk.total).toBe(length);
    expect(settledStep(walk, 1.3, scale).distance).toBe(1.3);
  });
});
