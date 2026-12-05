import { describe, expect, it } from "vitest";
import { amsterdamMap, type AmsterdamMap, type MapBuilding } from "../layout/amsterdam-map-data.ts";
import type { LightMap } from "../../../shared/three/map-tiles.ts";
import { bakeLight } from "./amsterdam-backdrop-light.ts";

const real = amsterdamMap();
// A house whose outline runs counter-clockwise, its front edge (0) facing -z.
const house: MapBuilding = {
  index: 0, rings: [[[0, 0], [4, 0], [4, 4], [0, 4]]], use: "house", roof: "flat", top: 4, base: 0, year: 1700, centre: [2, 2], box: [0, 4, 0, 4],
};
const map: AmsterdamMap = {
  ...real, bounds: [-20, 20, -20, 20], buildings: [house], furniture: [{ kind: "lamp", at: [-10, -10] }, { kind: "bench", at: [10, 10] }],
};

// The light the shader reads at a point: the texel holding it, as the texture's frame places it.
function sample({ data, width, height, frame: [left, near, w, d] }: LightMap, x: number, z: number): [number, number] {
  const i = Math.min(width - 1, Math.floor((x - left) / w * width)), j = Math.min(height - 1, Math.floor((z - near) / d * height));
  return [data[(j * width + i) * 2]!, data[(j * width + i) * 2 + 1]!];
}

describe("the baked night light", () => {
  const light = bakeLight(map, new Map([[0, new Set([0])]]));

  it("pools each lamp's light round its foot, brightest under it, and leaves the rest of the map dark", () => {
    const [under] = sample(light, -10, -10), [near] = sample(light, -8, -10), [far] = sample(light, -10, -4);
    expect(under).toBeGreaterThan(120);
    expect(near).toBeGreaterThan(0);
    expect(near).toBeLessThan(under);
    expect(far).toBe(0);
    // A bench gives no light.
    expect(sample(light, 10, 10)).toEqual([0, 0]);
  });

  it("spills red onto the street before a red-light window and not behind the house", () => {
    expect(sample(light, 2, -0.5)[1]).toBeGreaterThan(40);
    expect(sample(light, 2, 5)[1]).toBe(0);
    expect(sample(light, 2, -0.5)[0]).toBe(0);
  });
});
