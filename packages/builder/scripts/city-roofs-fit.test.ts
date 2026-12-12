import { describe, expect, it } from "vitest";
import { roofHeight } from "../src/worlds/engines/street/layout/city-map-roof-model.ts";
import { bagId, rdToWgs84 } from "./city-roofs-bag.ts";
import { fitRoof, type Face } from "./city-roofs-fit.ts";

// A 4 by 10 unit house along x in its own frame: a gable with its ridge along x at z = 2, eaves at 5 units, ridge at 7.
const house = [[[0, 0], [10, 0], [10, 4], [0, 4]] as [number, number][]];
const slopes = (to: number): Face[] => [
  [[0, 0, 5], [to, 0, 5], [to, 2, 7], [0, 2, 7]],
  [[0, 2, 7], [to, 2, 7], [to, 4, 5], [0, 4, 5]],
];

describe("roof fitting", () => {
  it("fits a gable as one piece of two planes with its real ridge", () => {
    const fit = fitRoof(slopes(10), house, [0, 0])!;
    expect(fit.kind).toBe("single");
    expect(fit.bad).toBe(0);
    expect(fit.model.pieces[0]!.planes).toHaveLength(2);
    expect(roofHeight(fit.model, 5, 2)).toBeCloseTo(7, 1);
    expect(roofHeight(fit.model, 5, 0)).toBeCloseTo(5, 1);
  });

  it("fits a canal house's gable in front and flat roof behind as pieces that step down", () => {
    const fit = fitRoof([...slopes(6), [[6, 0, 3], [10, 0, 3], [10, 4, 3], [6, 4, 3]]], house, [0, 0])!;
    expect(fit.kind).toBe("pieces");
    expect(fit.bad).toBeLessThan(0.06);
    expect(roofHeight(fit.model, 3, 2)).toBeCloseTo(7, 1);
    expect(roofHeight(fit.model, 8.5, 2)).toBeCloseTo(3, 1);
  });

  it("never stands a flat roof over the slope beside it", () => {
    // A gable over the front, a flat roof at 6 units behind it wrapping round the back of its slope in an L: a flat
    // piece over the L's box would stand over the front slope's lower half, which rises from 5 to 7.
    const fit = fitRoof([
      [[0, 0, 5], [6, 0, 5], [6, 2, 7], [0, 2, 7]],
      [[0, 2, 7], [3, 2, 7], [3, 4, 5], [0, 4, 5]],
      [[3, 2, 7], [6, 2, 7], [6, 3, 6], [3, 3, 6]],
      [[6, 0, 6], [10, 0, 6], [10, 4, 6], [3, 4, 6], [3, 3, 6], [6, 3, 6]],
    ], house, [0, 0])!;
    for (const x of [0.5, 2, 3.5, 5.5]) expect(roofHeight(fit.model, x, 0.5)).toBeCloseTo(5.5, 1);
    expect(roofHeight(fit.model, 8, 2)).toBeCloseTo(6, 1);
    expect(roofHeight(fit.model, 4.5, 3.5)).toBeCloseTo(6, 1);
  });

  it("stops a slope fitted over half the footprint on a flat base at its lowest real corner", () => {
    // A lean-to over the back half, from 1 unit at z = 2 up to 3 at z = 4: carried on to the front wall it would fall to -1.
    const fit = fitRoof([[[0, 2, 1], [10, 2, 1], [10, 4, 3], [0, 4, 3]]], house, [0, 0])!;
    expect(fit.model.base).toBeCloseTo(1, 5);
    expect(roofHeight(fit.model, 5, 0)).toBeCloseTo(1, 5);
    expect(roofHeight(fit.model, 5, 4)).toBeCloseTo(3, 1);
  });

  it("uses the median surveyed height when one flat plane must stand for a complex roof", () => {
    // The largest single face is a low annex. The higher terraces cover twice as much ground.
    const strip = (x: number, end: number, y: number): Face => [[x, 0, y], [end, 0, y], [end, 4, y], [x, 4, y]];
    const faces = [strip(0, 30, 2), ...Array.from({ length: 60 }, (_, i) => strip(30 + i, 31 + i, 6 + (i % 2)))];
    const footprint = [[[0, 0], [90, 0], [90, 4], [0, 4]] as [number, number][]];
    const fit = fitRoof(faces, footprint, [0, 0], true)!;
    expect(fit.kind).toBe("single");
    expect(roofHeight(fit.model, 45, 2)).toBeCloseTo(6);
    expect(roofHeight(fitRoof(faces, footprint, [0, 0])!.model, 45, 2)).toBeCloseTo(2);
  });

  it("finds nothing to fit on walls alone", () => {
    expect(fitRoof([[[0, 0, 0], [10, 0, 0], [10, 0, 5], [0, 0, 5]]], house, [0, 0])).toBeUndefined();
  });

  it("turns the Dutch grid into latitude and longitude, and mapped ids into the 3D BAG's", () => {
    const [lat, lon] = rdToWgs84(155000, 463000);
    expect(lat).toBeCloseTo(52.1551744, 6);
    expect(lon).toBeCloseTo(5.38720621, 6);
    expect(bagId("363100012061429")).toBe("NL.IMBAG.Pand.0363100012061429");
  });
});
