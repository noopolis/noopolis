import { expect, test } from "vitest";
import { nightFinish } from "./doral-night.ts";
import { palmSkirt } from "./doral-palm-crowns.ts";

test("both sides of a leaf see the sun in world space, independently of skylight", () => {
  const shader = nightFinish("royal-palm-d", "palm_leaves", "foliage");
  expect(shader).toContain("dot(inverseTransformDirection(normal, viewMatrix), uDoralSunDir)");
  expect(shader).toContain("max(-incidence, 0.)");
  expect(shader).toContain("max(incidence, 0.)");
  expect(shader).toContain("smoothstep(.30, .92, uDoralSunStrength)");
  expect(shader).not.toContain("normalize(vViewPosition)");
});

test("hanging leaves encircle the royal shaft, while date fronds spread from the low bud", () => {
  for (const [part, x, y, z] of [
    ["royal-palm-d", 1.8, 12.5, 1.28], ["royal-palm-a", .58, 12.65, 1.15], ["date-palm", 0, 4, 0],
  ] as const) {
    const skirt = palmSkirt(part)!;
    const pos = skirt.geometry.getAttribute("position"), sectors = new Set<number>();
    let high = 0, low = 0;
    for (let i = 0; i < pos.count; i++) {
      const dx = pos.getX(i) - x, dz = pos.getZ(i) - z, dy = pos.getY(i) - y;
      if (Math.hypot(dx, dz) < 1) continue;
      sectors.add(Math.floor(Math.atan2(dx, dz) * 8 / Math.PI));
      high = Math.max(high, dy);
      low = Math.min(low, dy);
    }
    expect(sectors.size).toBe(16);
    expect(high).toBeGreaterThan(part === "date-palm" ? 2 : .6);
    expect(low).toBeLessThan(part === "date-palm" ? -1 : -2.6);
    expect(skirt.geometry.index!.count / 3).toBeLessThan(1100);
    skirt.geometry.dispose();
    skirt.material.dispose();
  }
  expect(palmSkirt("coconut-palm")).toBeUndefined();
});
