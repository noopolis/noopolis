import { describe, expect, it } from "vitest";
import { drawRoofModel } from "./city-map-roof-draw.ts";
import { readRoofModel, roofBreaks, roofHeight, roofRange, runHeights, writeRoofModel, type RoofFrame, type RoofModel } from "./city-map-roof-model.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

// A 4 by 10 unit house along x: a gable whose ridge runs along x at z = 2, eaves at 5 units, ridge at 7.
const house: Point2[] = [[0, 0], [10, 0], [10, 4], [0, 4]];
const gable: RoofModel = { base: 0, pieces: [{ planes: [{ h: 7, x: 5, z: 2, gx: 0, gz: -1 }, { h: 7, x: 5, z: 2, gx: 0, gz: 1 }] }] };
// The same with a flat roof at 3 units over its last 4 units, and a dormer standing out of the first slope.
const stepped: RoofModel = {
  base: 0,
  pieces: [
    { planes: gable.pieces[0]!.planes, region: [[0, -1], [6, -1], [6, 5], [0, 5]] },
    { planes: [{ h: 3, x: 0, z: 0, gx: 0, gz: 0 }] },
    { planes: [{ h: 6.4, x: 0, z: 0, gx: 0, gz: 0 }], region: [[2, 0], [3, 0], [3, 1.6], [2, 1.6]] },
  ],
};

const areaOf = (a: Point3, b: Point3, c: Point3): number => Math.abs((b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2])) / 2;

describe("real roofs", () => {
  it("gives a gable's height: the ridge along its middle, the eaves along its long walls", () => {
    expect(roofHeight(gable, 3, 2)).toBeCloseTo(7);
    expect(roofHeight(gable, 3, 0)).toBeCloseTo(5);
    expect(roofHeight(gable, 3, 4)).toBeCloseTo(5);
    expect(roofRange(gable, [house])).toEqual([expect.closeTo(5), expect.closeTo(7)]);
  });

  it("splits a gable end at the ridge, so the wall top rises to it and falls again", () => {
    const end = roofBreaks(gable, [0, 0], [0, 4]);
    expect(end).toHaveLength(3);
    expect(end[1]![1]).toBeCloseTo(2);
    expect(runHeights(gable, end[0]!, end[1]!)).toEqual([expect.closeTo(5, 2), expect.closeTo(7, 2)]);
  });

  it("steps down to the flat roof behind and up the dormer's cheeks", () => {
    expect(roofHeight(stepped, 8, 2)).toBeCloseTo(3);
    expect(roofHeight(stepped, 2.5, 0.5)).toBeCloseTo(6.4);
    // The long wall breaks where the gable's region ends: the gable's eave before, the flat roof after.
    const wall = roofBreaks(stepped, [0, 0], [10, 0]);
    const at6 = wall.findIndex((p) => Math.abs(p[0] - 6) < 1e-6);
    expect(at6).toBeGreaterThan(0);
    expect(runHeights(stepped, wall[at6 - 1]!, wall[at6]!)[1]).toBeCloseTo(5, 2);
    expect(runHeights(stepped, wall[at6]!, wall[at6 + 1]!)[0]).toBeCloseTo(3, 2);
  });

  it("covers the footprint once with slopes and stands sides where one part rises over another", () => {
    let area = 0, sides = 0;
    drawRoofModel(gable, [house], 0, { slope: (a, b, c) => { area += areaOf(a, b, c); }, side: () => { sides++; } });
    expect(area).toBeCloseTo(40);
    expect(sides).toBe(0);
    drawRoofModel(stepped, [house], 0, { slope: () => undefined, side: () => { sides++; } });
    // The gable's end over the flat roof, and the dormer's front and two cheeks (its back meets the slope above it).
    expect(sides).toBeGreaterThanOrEqual(4);
  });

  it("reads back what it writes, in the footprint's frame", () => {
    const frame: RoofFrame = { u: [1, 0], v: [0, 1], lo: [0, 0], hi: [10, 4] };
    const framed: RoofModel = { base: 0, pieces: [stepped.pieces[0]!, stepped.pieces[1]!] };
    const out: number[] = [];
    writeRoofModel(framed, frame, out);
    const [back, next] = readRoofModel(out, 0, frame);
    expect(next).toBe(out.length);
    for (const [x, z] of [[1, 1], [3, 2], [5.5, 3.5], [8, 1]] as const) expect(roofHeight(back, x, z)).toBeCloseTo(roofHeight(framed, x, z), 1);
  });
});
