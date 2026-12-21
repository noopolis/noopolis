import { describe, expect, it } from "vitest";
import { drawRoofModel, drawRoofModelInSteps, type RoofFaces } from "./city-map-roof-draw.ts";
import { readRoofModel, roofBreaks, roofHeight, roofRange, runHeights, simplerRoof, writeRoofModel, type RoofFrame, type RoofModel } from "./city-map-roof-model.ts";
import { meetWalls } from "./city-map-roof-walls.ts";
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

  it("starts a wall run at the region box when a sharp corner extends past it", () => {
    const model: RoofModel = { base: 2, pieces: [
      { planes: [{ h: 6, x: 0, z: 0, gx: 0, gz: 0 }], region: [[2, 0], [10, 0], [10, 0.4]] },
    ] };
    const wall = roofBreaks(model, [0, 0], [10, 0]);
    const start = wall.at(-2)!;
    expect(start[0]).toBeCloseTo(1.999, 5);
    expect(runHeights(model, start, [10, 0])).toEqual([6, 6]);
  });

  it("counts the low side of a step in the roof's range", () => {
    // The gable over the first 6 units, and behind it a slope rising from 1 unit at the step to 5 at the end wall.
    const behind: RoofModel = { base: 0, pieces: [stepped.pieces[0]!, { planes: [{ h: 1, x: 6, z: 2, gx: 1, gz: 0 }] }] };
    expect(roofRange(behind, [house])[0]).toBeCloseTo(1, 2);
  });

  it("folds a side wall's top where a lean-to rises out of its flat base", () => {
    // A slope from -1 at the front wall to 3 at the back, stopped on a base at 1: flat to z = 2, then rising.
    const leanTo: RoofModel = { base: 1, pieces: [{ planes: [{ h: 1, x: 5, z: 2, gx: 0, gz: 1 }] }] };
    const side = roofBreaks(leanTo, [0, 0], [0, 4]);
    expect(side).toHaveLength(3);
    expect(side[1]![1]).toBeCloseTo(2);
    expect(runHeights(leanTo, side[0]!, side[1]!)).toEqual([expect.closeTo(1, 2), expect.closeTo(1, 2)]);
    expect(runHeights(leanTo, side[1]!, side[2]!)).toEqual([expect.closeTo(1, 2), expect.closeTo(3, 2)]);
  });

  it("steps down to the flat roof behind and up the dormer's cheeks", () => {
    expect(roofHeight(stepped, 8, 2)).toBeCloseTo(3);
    expect(roofHeight(stepped, 2.5, 0.5)).toBeCloseTo(6.4);
    // The long wall breaks where the gable's region ends, past its slack: the gable's eave before, the flat roof after.
    const wall = roofBreaks(stepped, [0, 0], [10, 0]);
    const at6 = wall.findIndex((p) => p[0] > 6 && p[0] < 6.002);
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

  it("retains the lower roof between two raised wings", () => {
    const wing = (l: number, r: number) => ({
      region: [[l, 0], [r, 0], [r, 4], [l, 4]] as Point2[],
      planes: [{ h: 6, x: 0, z: 0, gx: 0, gz: 0 }],
    });
    const centre: Point3 = [5, 2, 2];
    let covered = false;
    drawRoofModel({ base: 2, pieces: [wing(0, 3), wing(7, 10)] }, [house], 0, {
      slope(a, b, c) {
        if ([a, b, c].every(p => p[1] === centre[1])) {
          const parts = areaOf(centre, a, b) + areaOf(centre, b, c) + areaOf(centre, c, a);
          if (Math.abs(parts - areaOf(a, b, c)) < 1e-6) covered = true;
        }
      },
      side: () => undefined,
    });
    expect(covered).toBe(true);
  });

  it("stands a side on the roof beside it: across a closed seam, down to the base in a real gap, and stepping where that roof steps", () => {
    const flat = (h: number, region: Point2[]): RoofModel["pieces"][number] => ({ planes: [{ h, x: 0, z: 0, gx: 0, gz: 0 }], region });
    const feet = (model: RoofModel): [number, number][] => {
      const out: [number, number][] = [];
      drawRoofModel(model, [house], 0, { slope: () => undefined, side: (_p, _r, lo) => { out.push([lo[0], lo[1]]); } });
      return out;
    };
    // Two flat roofs with a fitted seam one region step wide between them, over a base at 1: meetWalls closes it.
    const seamed: RoofModel = { base: 1, pieces: [flat(8, [[0, -1], [4.95, -1], [4.95, 5], [0, 5]]), flat(7, [[5.05, -1], [10, -1], [10, 5], [5.05, 5]])] };
    expect(feet(meetWalls(seamed, [house]))).toEqual([[expect.closeTo(7), expect.closeTo(7)]]);
    // A wider gap is a real one: the side stands down to the base, so no hole opens beside it.
    const gapped: RoofModel = { base: 1, pieces: [flat(8, [[0, -1], [4.8, -1], [4.8, 5], [0, 5]]), flat(7, [[5.2, -1], [10, -1], [10, 5], [5.2, 5]])] };
    for (const [a, b] of feet(meetWalls(gapped, [house]))) expect([a, b]).toEqual([expect.closeTo(1), expect.closeTo(1)]);
    // A tall roof beside a lower one over half its end and the base over the other half: the side steps, never slants.
    const stepping: RoofModel = { base: 1, pieces: [flat(8, [[0, -1], [6, -1], [6, 5], [0, 5]]), flat(7, [[6, -1], [11, -1], [11, 2], [6, 2]])] };
    const ends = feet(stepping);
    for (const [a, b] of ends) expect(a).toBeCloseTo(b, 2);
    expect(new Set(ends.map(([a]) => Math.round(a)))).toEqual(new Set([1, 7]));
  });

  it("stops a slope on its base, near and from afar, never below the real roof's lowest", () => {
    let low = Infinity;
    const leanTo: RoofModel = { base: 1, pieces: [{ planes: [{ h: 1, x: 5, z: 2, gx: 0, gz: 1 }] }] };
    drawRoofModel(leanTo, [house], 0, { slope: (a, b, c) => { for (const p of [a, b, c]) low = Math.min(low, p[1]); }, side: () => undefined });
    expect(low).toBeCloseTo(1, 5);
    // A lean-to over the back 6 units, rising along x from 4, and a flat roof at 4 over the first 4: from afar the
    // lean-to alone would run on down to 2 at the end wall.
    const wing: RoofModel = { base: 0, pieces: [
      { planes: [{ h: 4, x: 4, z: 2, gx: 0.5, gz: 0 }], region: [[4, -1], [11, -1], [11, 5], [4, 5]] },
      { planes: [{ h: 4, x: 0, z: 0, gx: 0, gz: 0 }], region: [[-1, -1], [4, -1], [4, 5], [-1, 5]] },
    ] };
    const far = simplerRoof(wing, [house], 0.5, 0.2);
    expect(far.pieces).toHaveLength(1);
    expect(roofHeight(far, 0, 2)).toBeCloseTo(4, 5);
    expect(roofHeight(far, 10, 2)).toBeCloseTo(7, 5);
  });

  it("meets its footprint's walls where a snapped region stops short of one or cuts off a jog", () => {
    // A front wall with a jog at its end: one flat piece stops 0.05 short of the front, the other cuts off the jog.
    const jogged: Point2[] = [[0, 0], [10, 0], [10.1, 0.1], [10.1, 4], [0, 4]];
    const snapped: RoofModel = {
      base: 2,
      pieces: [
        { planes: [{ h: 6, x: 0, z: 0, gx: 0, gz: 0 }], region: [[0, 0.05], [5, 0.05], [5, 4], [0, 4]] },
        { planes: [{ h: 6, x: 0, z: 0, gx: 0, gz: 0 }], region: [[5, 0], [10.1, 0.1], [10.1, 4], [5, 4]] },
      ],
    };
    const walls: Point2[] = [[0.5, 0], [2.5, 0], [4.9, 0], [7.5, 0], [9.9, 0], [10.05, 0.05], [10.1, 2], [0, 2], [3, 4]];
    expect(walls.map(([x, z]) => roofHeight(snapped, x, z))).toContain(2);
    const met = meetWalls(snapped, [jogged]);
    for (const [x, z] of walls) expect(roofHeight(met, x, z), `${x},${z}`).toBe(6);
    expect(roofHeight(met, 3, 2)).toBe(6);
    // A region snapped down to a line covers nothing: its steep plane stays off the roof.
    const sliver: RoofModel = { base: 2, pieces: [...snapped.pieces, { planes: [{ h: 6, x: 0, z: 0, gx: 3, gz: 0 }], region: [[2, 2], [3, 2], [4, 2]] }] };
    expect(meetWalls(sliver, [jogged]).pieces).toHaveLength(2);
  });

  it("closes a one-step rounding seam without filling a wider setback", () => {
    const strip = (left: number, right: number) => ({
      planes: [{ h: 6, x: 0, z: 0, gx: 0, gz: 0 }],
      region: [[left, 0], [right, 0], [right, 4], [left, 4]] as Point2[],
    });
    const model = meetWalls({ base: 2, pieces: [strip(0, 4.9), strip(5, 8)] }, [house]);
    expect(roofHeight(model, 4.95, 2)).toBe(6);
    expect(roofHeight(model, 8.1, 2)).toBe(2);
  });

  it("does not extend the wall beyond a corrected roof edge", () => {
    const model = meetWalls({ base: 2, pieces: [
      { planes: [{ h: 6, x: 0, z: 0, gx: 0, gz: 0 }], region: [[0, 0], [5, 0], [5, 4], [0, 4]] },
    ] }, [house]);
    const edge = Math.max(...model.pieces[0]!.region!.map(([x]) => x));
    expect(roofHeight(model, edge + 0.0005, 0)).toBe(2);
    expect(roofBreaks(model, [0, 0], [10, 0])[1]![0]).toBeCloseTo(edge, 5);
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

  it("draws a roof that two overlapping pieces share in one plane once", () => {
    // Two flat pieces at one height whose regions overlap by a seam's closing, and a third covering the base's height.
    const flat = (h: number, region: Point2[]): RoofModel["pieces"][number] => ({ planes: [{ h, x: 0, z: 0, gx: 0, gz: 0 }], region });
    const model: RoofModel = { base: 3, pieces: [flat(6, [[0, 0], [5.05, 0], [5.05, 4], [0, 4]]), flat(6, [[4.95, 0], [10, 0], [10, 4], [4.95, 4]]),
      flat(3, [[0, 0], [2, 0], [2, 4], [0, 4]])] };
    let high = 0, low = 0;
    drawRoofModel(model, [house], 0, { side: () => undefined, slope: (a, b, c) => {
      const area = Math.abs((b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2])) / 2;
      if (a[1] > 5) high += area; else low += area;
    } });
    // Under the pieces, the base itself (the footprint's 40 square units), never the piece at its height again.
    expect(high).toBeCloseTo(40, 5);
    expect(low).toBeCloseTo(40, 5);
  });

  it("folds a wall's roof line where a plane meets the ground", () => {
    // A lean-to with no base, from 2 units at z = 4 down to -2 at z = 0: the wall along x = 0 folds at z = 2.
    const model: RoofModel = { base: 0, pieces: [{ planes: [{ h: 2, x: 0, z: 4, gx: 0, gz: 1 }] }, { planes: [{ h: 9, x: 0, z: 0, gx: 0, gz: 0 }], region: [[8, 0], [10, 0], [10, 4], [8, 4]] }] };
    expect(roofBreaks(model, [0, 0], [0, 4]).map(([, z]) => z)).toEqual([0, expect.closeTo(2), 4]);
  });

  it("draws a large roof in short steps, the same faces as at once", () => {
    // A hotel's roof of a hundred flat pieces at four heights over a 20 unit square.
    const square: Point2[] = [[0, 0], [20, 0], [20, 20], [0, 20]], pieces: RoofModel["pieces"] = [];
    for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++)
      pieces.push({ planes: [{ h: 3 + (i * 3 + j) % 4, x: 0, z: 0, gx: 0, gz: 0 }], region: [[i * 2, j * 2], [i * 2 + 2, j * 2], [i * 2 + 2, j * 2 + 2], [i * 2, j * 2 + 2]] });
    const hotel: RoofModel = { base: 0, pieces };
    const record = (out: string[]): RoofFaces => ({ slope: (...face) => void out.push(JSON.stringify(face)), side: (...face) => void out.push(JSON.stringify(face)) });
    const whole: string[] = [], stepped: string[] = [];
    drawRoofModel(hotel, [square], 0, record(whole));
    const steps = drawRoofModelInSteps(hotel, [square], 0, record(stepped));
    let yields = 0;
    while (!steps.next().done) yields++;
    expect(stepped).toEqual(whole);
    expect(yields).toBeGreaterThanOrEqual(6);
  });
});
