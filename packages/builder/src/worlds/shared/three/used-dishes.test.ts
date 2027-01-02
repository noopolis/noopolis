import { expect, it } from "vitest";
import { usedDishes } from "./used-dishes.ts";

it("stands a plate and a cup on their foot where they were left", () => {
  const parts = usedDishes([{ what: "plate", at: [1, 2, 3], heading: 0, scale: 1 }, { what: "cup", at: [4, 2, 3], heading: Math.PI / 2, scale: 2 }]);
  expect(parts.map((part) => [part.id, part.at, part.scale])).toEqual([["dish/0", [1, 2, 3], 1], ["dish/1", [4, 2, 3], 2]]);
  for (const { mesh } of parts) {
    const heights = mesh.vertices.filter((_, i) => i % 6 === 1);
    expect(mesh.vertices.length).toBeGreaterThan(0);
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...heights)).toBeLessThan(.07);
  }
  expect(usedDishes([{ what: "cup", at: [0, 0, 0], heading: 0, scale: 1 }])[0]!.mesh).toBe(parts[1]!.mesh);
});
