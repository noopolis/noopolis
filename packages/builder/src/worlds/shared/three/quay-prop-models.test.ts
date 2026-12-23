import { expect, test } from "vitest";
import { quayPropMesh, quayPropSize } from "./quay-prop-models.ts";

const KINDS = ["stoep", "steps-left", "steps-right", "steps-front", "bench", "bench-teak", "pots", "tubs", "shrub", "charger", "parking-machine", "bollard"].map((name) => "quay-" + name);

test("every quay model stands on the ground, gets lighter with distance and keeps its size", () => {
  for (const kind of KINDS) {
    const [near, mid, far] = (["near", "mid", "far"] as const).map((lod) => quayPropMesh(kind, lod)!.length / 18);
    expect(mid, kind).toBeLessThanOrEqual(near!);
    expect(far, kind).toBeLessThanOrEqual(mid!);
    expect(near, kind).toBeLessThan(2500);
    let low = Infinity;
    const mesh = quayPropMesh(kind, "near")!;
    for (let i = 1; i < mesh.length; i += 6) low = Math.min(low, mesh[i]!);
    expect(Math.abs(low), kind).toBeLessThan(0.02);
    expect(Math.max(...quayPropSize(kind)!), kind).toBeLessThan(3);
  }
  expect(quayPropMesh("quay-nothing", "near")).toBeUndefined();
});

test("the flat tops of the steps look up on both hands", () => {
  for (const kind of ["quay-steps-left", "quay-steps-right"]) {
    const v = quayPropMesh(kind, "far")!;
    let up = 0, down = 0;
    for (let i = 0; i < v.length; i += 18) {
      const n = (v[i + 8]! - v[i + 2]!) * (v[i + 12]! - v[i]!) - (v[i + 6]! - v[i]!) * (v[i + 14]! - v[i + 2]!);
      if (n > 1e-6) up++; else if (n < -1e-6) down++;
    }
    expect([up, down], kind).toEqual([8, 0]);
  }
});

test("the canal lantern stands 4.7 m tall under its crown, and only its four panes glow", () => {
  for (const lod of ["near", "mid", "far"] as const) {
    const mesh = quayPropMesh("quay-lantern", lod)!, glow: number[] = [];
    for (let i = 0; i < mesh.length; i += 6) if (mesh[i + 5]! < 0) glow.push(mesh[i + 1]!);
    expect(glow, lod).toHaveLength(4 * 6);
    expect(Math.min(...glow)).toBeGreaterThan(3.6);
    expect(quayPropSize("quay-lantern")![2]).toBeCloseTo(4.72, 1);
  }
});
