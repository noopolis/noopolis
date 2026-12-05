import { describe, expect, it } from "vitest";
import { amsterdamMap, type AmsterdamMap, type MapBuilding } from "../layout/amsterdam-map-data.ts";
import type { LightMap } from "../../../shared/three/map-tiles.ts";
import { LAMP_HEAD, RED_WINDOW, bakeLight } from "./amsterdam-backdrop-light.ts";

const real = amsterdamMap();
// A house whose outline runs counter-clockwise, its front edge (0) facing -z.
const house: MapBuilding = {
  index: 0, rings: [[[0, 0], [4, 0], [4, 4], [0, 4]]], use: "house", roof: "flat", top: 4, base: 0, year: 1700, centre: [2, 2], box: [0, 4, 0, 4],
};
const map: AmsterdamMap = {
  ...real, bounds: [-20, 20, -20, 20], buildings: [house], furniture: [{ kind: "lamp", at: [-10, -10] }, { kind: "bench", at: [10, 10] }],
};

// The texel the shader reads at a point, as the texture's frame places it: lamp light, red light, lamp heads, red windows.
function texel({ data, width, height, frame: [left, near, w, d] }: LightMap, x: number, z: number): [number, number, number, number] {
  const i = Math.min(width - 1, Math.floor((x - left) / w * width)), j = Math.min(height - 1, Math.floor((z - near) / d * height));
  const at = (j * width + i) * 4;
  return [data[at]!, data[at + 1]!, data[at + 2]!, data[at + 3]!];
}
// The light thrown on the ground there.
function sample(light: LightMap, x: number, z: number): [number, number] {
  const [lamp, red] = texel(light, x, z);
  return [lamp, red];
}
// The lights standing there, which the water mirrors.
function sources(light: LightMap, x: number, z: number): [number, number] {
  const [, , lamp, red] = texel(light, x, z);
  return [lamp, red];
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

  it("marks each lamp head and red window as a point of its own, for the water to mirror", () => {
    // The lamp's head stands over its foot, its light a pool far wider than the head.
    expect(sources(light, -10, -10)[0]).toBeGreaterThan(150);
    expect(sources(light, -8, -10)[0]).toBe(0);
    expect(sample(light, -8, -10)[0]).toBeGreaterThan(0);
    // The red windows stand in the lit front, not out in the street their light spills over.
    expect(sources(light, 2, 0)[1]).toBeGreaterThan(60);
    expect(sources(light, 2, -2)[1]).toBe(0);
    expect(sources(light, 2, 5)).toEqual([0, 0]);
    expect(sources(light, 10, 10)).toEqual([0, 0]);
    expect(light.sources).toEqual([LAMP_HEAD, RED_WINDOW]);
  });
});
