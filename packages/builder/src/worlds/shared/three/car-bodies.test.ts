import { describe, expect, it } from "vitest";
import { carBody, carShapes } from "./car-bodies.ts";
import { cityMesh } from "./city-mesh.ts";
import { listingWheels } from "./vehicle-parts.ts";
import { metres, PERSON_MODEL_HEIGHT, VEHICLE_SIZES, type Point } from "../layout/index.ts";
import { lookModel } from "./body-look-models.ts";

type Vec = readonly [number, number, number];
const vec = (p: Point): Vec => [p[0] ?? 0, p[1] ?? 0, p[2] ?? 0];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// A face the mesh fans from its first corner must be convex: every corner turns the same way about its normal.
function convex(corners: readonly Point[]): boolean {
  const points = corners.map(vec);
  const n = points.reduce<Vec>((sum, p, i) => {
    const q = points[(i + 1) % points.length]!;
    return [sum[0] + (p[1] - q[1]) * (p[2] + q[2]), sum[1] + (p[2] - q[2]) * (p[0] + q[0]), sum[2] + (p[0] - q[0]) * (p[1] + q[1])];
  }, [0, 0, 0]);
  return points.every((p, i) => {
    const a = points[(i + points.length - 1) % points.length]!, b = points[(i + 1) % points.length]!;
    return dot(cross(sub(p, a), sub(b, p)), n) >= -1e-9;
  });
}

describe("car bodies", () => {
  it("are sized by the metre the drawn people set", () => {
    // The average standing adult of the people look, over many ids, is the height vehicle-sizes.ts takes as 1.72 m.
    const heights = Array.from({ length: 400 }, (_, i) => lookModel("person", "walker-" + i)).filter((m) => m && !m.child).map((m) => {
      const ys = [m!.mid, ...m!.parts].flatMap((part) => part.faces.flatMap((f) => f.points.map((p) => p[1] ?? 0)));
      return (Math.max(...ys) - Math.min(...ys)) * m!.scale;
    });
    const mean = heights.reduce((a, b) => a + b, 0) / heights.length;
    expect(Math.abs(mean / PERSON_MODEL_HEIGHT - 1)).toBeLessThan(.03);
  });

  it.each(Object.entries(carShapes))("draws the %s as convex faces at its real size", (form, shape) => {
    const m = cityMesh();
    const wheels = listingWheels(() => carBody(m, shape, "#c04050"), false);
    expect(m.faces.every((f) => convex(f.points))).toBe(true);
    const axis = (k: number): number => {
      const values = m.faces.flatMap((f) => f.points.map((p) => vec(p)[k]!));
      return Math.max(...values) - Math.min(...values);
    };
    // Length and roof height within 3% of the real car's, beside people drawn 1.72 m tall; mirrors stand out a little.
    const real = VEHICLE_SIZES[form as keyof typeof carShapes];
    expect(axis(0) / metres(real.length)).toBeCloseTo(1, 1);
    expect(Math.abs(axis(0) / metres(real.length) - 1)).toBeLessThan(.03);
    expect(Math.abs(axis(1) / metres(real.height) - 1)).toBeLessThan(.03);
    expect(axis(2)).toBeGreaterThan(metres(real.width) * .97);
    expect(axis(2)).toBeLessThan(metres(real.width + .3));
    // Four wheels on two axles, within the body's width.
    expect(wheels).toHaveLength(4);
    expect(new Set(wheels.map((w) => w.x))).toEqual(new Set(shape.axles));
    for (const w of wheels) expect(Math.abs(w.z) + w.depth / 2).toBeLessThanOrEqual(shape.side + .03);
  });

  it.each(Object.entries(carShapes))("cuts the %s's wheel arches clear of its wheels", (_, shape) => {
    const m = cityMesh();
    const wheels = listingWheels(() => carBody(m, shape, "#c04050"), true);
    for (const w of wheels) {
      for (const p of m.faces.flatMap((f) => f.points.map(vec))) {
        const inside = Math.hypot(p[0] - w.x, p[1] - w.y) < w.radius - 1e-6 && Math.abs(p[2] - w.z) < w.depth / 2;
        expect(inside).toBe(false);
      }
    }
  });
});
