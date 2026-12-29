import { expect, test } from "vitest";
import type { Point2 } from "../layout/street-path-types.ts";
import type { RoofModel, RoofPlane } from "../layout/city-map-roof-model.ts";
import { drawRealRoof } from "./city-backdrop-real-roofs.ts";
import { BackdropSink, triangulate } from "./city-backdrop-sink.ts";
import { plainCovers } from "./city-roof-covers.ts";

const rings: Point2[][] = [[[0, 0], [4, 0], [4, 6], [0, 6]]];
const flat = (h: number): RoofPlane => ({ x: 0, z: 0, h, gx: 0, gz: 0 });
function mesh(model: RoofModel) {
  const sink = new BackdropSink(128);
  drawRealRoof(sink, model, rings, [1, 0, 0], plainCovers([0, 0, 1]));
  return sink.result();
}

function sideArea(data: Float32Array, x: number) {
  let area = 0;
  for (let i = 0; i < data.length; i += 18) {
    if (![0, 6, 12].every(j => data[i + j] === Math.fround(x))) continue;
    const dy = (j: number) => data[i + j + 1]! - data[i + 1]!, dz = (j: number) => data[i + j + 2]! - data[i + 2]!;
    area += Math.abs(dy(6) * dz(12) - dz(6) * dy(12)) / 2;
  }
  return area;
}

test("a raised roof just inside the facade has a side down to the lower roof", () => {
  const data = mesh({ base: 2, pieces: [{ region: [[0.08, -1], [5, -1], [5, 7], [0.08, 7]], planes: [flat(6)] }] });
  expect(sideArea(data, 0.08)).toBeCloseTo(24);
});

test("a low step between two surveyed faces leans out instead of standing upright as a dark crack", () => {
  const paint = { cover: 0, color: [0.8, 0.8, 0.7] as const };
  const steps = (high: number) => mesh({ base: 0, pieces: [
    { region: [[-1, -1], [5, -1], [5, 7], [-1, 7]], planes: [flat(6)], paint },
    { region: [[2, -1], [5, -1], [5, 7], [2, 7]], planes: [flat(6 + high)], paint }] } as RoofModel);
  expect(sideArea(steps(0.3), 2)).toBe(0);
  // Its foot stands on the lower roof, as far out as the step is high.
  const xs = [...steps(0.3)].filter((_v, i) => i % 6 === 0);
  expect(xs.some((x) => Math.abs(x - 1.7) < 1e-6)).toBe(true);
  expect(sideArea(steps(1), 2)).toBeCloseTo(6);
});

test("a roof side tapering to a point only emits triangles with area", () => {
  const data = mesh({ base: 2, pieces: [{ region: [[1, -1], [5, -1], [5, 7], [1, 7]], planes: [{ ...flat(2), gz: 1 }] }] });
  let sides = 0;
  for (let i = 0; i < data.length; i += 18) {
    const points = [0, 6, 12].map(j => data.subarray(i + j, i + j + 3).join(","));
    if (data[i + 3]! > 0) sides++;
    expect(new Set(points).size).toBe(3);
  }
  expect(sides).toBe(1);
});

test("a roof side whose end stands a float's noise over its foot closes on that foot", () => {
  // A plane crossing just above the base at one end, as a break at a plane crossing leaves it: no sliver triangle there.
  const data = mesh({ base: 2, pieces: [{ region: [[1, -1], [5, -1], [5, 7], [1, 7]], planes: [{ ...flat(2 + 2e-6), gz: 1 }] }] });
  let sides = 0;
  for (let i = 0; i < data.length; i += 18) {
    if (data[i + 3]! <= 0) continue;
    sides++;
    const points = [0, 6, 12].map(j => [...data.subarray(i + j, i + j + 3)].map(n => Math.round(n * 1e4)).join(","));
    expect(new Set(points).size).toBe(3);
  }
  expect(sides).toBe(1);
});

test("a neighbouring piece across only part of the step sets the floor there", () => {
  const data = mesh({ base: 2, pieces: [
    { region: [[2, -1], [5, -1], [5, 7], [2, 7]], planes: [flat(6)] },
    { region: [[-1, -1], [2, -1], [2, 2], [-1, 2]], planes: [flat(4)] },
  ] });
  expect(sideArea(data, 2)).toBeCloseTo(2 * 2 + 4 * 4);
});

test("clipping a slope at a footprint corner leaves no collapsed fan triangles", () => {
  const data = mesh({ base: 0, pieces: [{ planes: [{ ...flat(4), gx: 1 }, { ...flat(4), gz: 1 }] }] });
  for (let i = 0; i < data.length; i += 18) {
    const points = [0, 6, 12].map(j => data.subarray(i + j, i + j + 3).join(","));
    expect(new Set(points).size).toBe(3);
  }
});

test("an ear of a flat roof that rounds to a line contributes no triangle", () => {
  const sink = new BackdropSink(128);
  sink.polygon([[[300, 100], [301, 99.9999999], [302, 100]]], 4, [1, 0, 0]);
  expect(sink.floats).toBe(0);
});

test("closing a roof outline and its courtyard preserves the triangulated roof", () => {
  const outer = rings[0]!, court: Point2[] = [[1, 2], [1, 4], [3, 4], [3, 2]];
  const faces = triangulate([outer, court]);
  expect(triangulate([[...outer, outer[0]!], [...court, court[0]!]])).toEqual(faces);
  const area = faces.reduce((sum, [a, b, c]) => sum +
    ((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2, 0);
  expect(area).toBe(20);
});

test("collinear roof corners cannot become an inverted triangle when the buffer rounds them", () => {
  // The closing corner and the first two lie on one line in the surveyed footprint.
  const ring: Point2[] = [[150.9, 530.2], [151.3, 531.5], [149, 532], [148, 527], [150.1, 527.6]];
  const sink = new BackdropSink(128);
  drawRealRoof(sink, { base: 0, pieces: [{ planes: [flat(5)] }] }, [ring], [1, 0, 0], plainCovers([0, 0, 1]));
  const data = sink.result();
  expect(data.length).toBeGreaterThan(0);
  for (let i = 0; i < data.length; i += 18) {
    const dx = (j: number) => data[i + j]! - data[i]!, dz = (j: number) => data[i + j + 2]! - data[i + 2]!;
    expect(dx(6) * dz(12) - dz(6) * dx(12)).toBeGreaterThan(0);
  }
});
