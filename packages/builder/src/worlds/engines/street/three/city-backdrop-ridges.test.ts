import { describe, expect, it } from "vitest";
import type { MapBuilding } from "../layout/city-map-data.ts";
import { heightAt, shellOf } from "./city-backdrop-buildings.ts";
import { gableOf, ridgeHeight, ridgesOf, splitAtFolds } from "./city-backdrop-ridges.ts";

const rect = (x0: number, z0: number, x1: number, z1: number): [number, number][] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const building = (rings: [number, number][][], use: MapBuilding["use"] = "house", roof: MapBuilding["roof"] = "unknown"): MapBuilding => ({
  index: 7, rings, use, roof, top: 8, base: 0, year: 0, centre: [10, 7], box: [0, 20, 0, 14],
});

describe("Amsterdam's deeper blocks", () => {
  it("draw a row of ridges with their eaves on the long walls, not a flat slab", () => {
    const block = building([rect(0, 0, 20, 14)]);
    const shell = shellOf(block, block, "amsterdam");
    expect(shell.gable?.count).toBeGreaterThanOrEqual(2);
    expect(heightAt(shell, 10, 0)).toBeCloseTo(shell.gable!.eave);
    expect(heightAt(shell, 10, 14)).toBeCloseTo(shell.gable!.eave);
    expect(Math.max(...Array.from({ length: 29 }, (_, i) => heightAt(shell, 10, i / 2)))).toBeCloseTo(shell.top);
  });

  it("cut each end wall at every ridge and valley, so it rises in a row of gables", () => {
    const g = ridgesOf(rect(0, 0, 20, 14), 8, 0)!;
    const points = splitAtFolds(g, [0, 0], [0, 14]);
    expect(points.length).toBe(2 * g.count! + 1);
    const tops = points.map(([x, z]) => ridgeHeight(g, x, z));
    expect(tops.filter((y) => Math.abs(y - (g.eave + g.rise)) < 1e-9).length).toBe(g.count);
  });

  it("keep one ridge, as before, for a house, and leave other cities' blocks flat", () => {
    const house = building([rect(0, 0, 8, 5)]);
    const shell = shellOf(house, house, "amsterdam");
    expect(shell.gable).toEqual(gableOf(rect(0, 0, 8, 5), shell.top, shell.floor));
    const block = building([rect(0, 0, 20, 14)]);
    expect(shellOf(block, block, "paris").gable).toBeUndefined();
  });

  it("gable Amsterdam's shop houses as its houses", () => {
    const shop = building([rect(0, 0, 8, 5)], "shop");
    expect(shellOf(shop, shop, "amsterdam").gable).toBeDefined();
  });
});
