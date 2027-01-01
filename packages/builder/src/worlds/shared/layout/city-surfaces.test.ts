import assert from "node:assert/strict";
import { test, vi } from "vitest";
import { citySurfaceIndex, type SurfaceFace } from "./city-surfaces.ts";

test("vertical rays keep the ground, slope and ceiling across multiple pages of triangles", () => {
  const faces: SurfaceFace[] = Array.from({ length: 2050 }, (_, y) => ({
    points: [[0, y, 0], [1, y + .25, 0], [1, y + .5, 1], [0, y + .25, 1]],
  }));
  const surface = citySurfaceIndex([0, 1, 0, 1], faces, face => face === faces[0]);
  assert.equal(surface.height, 2049.5);
  for (const [x, z] of [[.25, .75], [.75, .25], [.5, .5]] as const) {
    assert.equal(surface.sample(x, z), 2049.25);
    assert.equal(surface.sample(x, z, true), .25);
    assert.equal(surface.sample(x, z, false, 1024.25), 1024.25);
    assert.equal(surface.sample(x, z, false, 1024.249999), 1023.25);
    assert.equal(surface.sample(x, z, true, 0), -Infinity);
  }
  assert.ok(surface.hasSurface(0, .5, 0, .5, 2049, 2050));
  assert.ok(!surface.hasSurface(0, .5, 0, .5, 2050, 2051));
});

test("the surface index packs valid triangles into bounded pages and skips vertical walls", () => {
  const allocations: number[] = [];
  vi.stubGlobal("Float64Array", new Proxy(Float64Array, {
    construct(target, args) {
      const data = Reflect.construct(target, args) as Float64Array;
      allocations.push(data.byteLength);
      return data;
    },
  }));
  try {
    const roof = { points: [[0, 0, 0], [1, 0, 0], [1, 0, 1]] };
    const wall = { points: [[0, 0, 0], [1, 0, 0], [1, 1, 0]] };
    const faces = Array.from({ length: 8192 }, (_, i) => i % 2 ? roof : wall);
    citySurfaceIndex([0, 1, 0, 1], faces);
    const bytes = allocations.reduce((sum, size) => sum + size, 0);
    assert.ok(bytes >= 4096 * 8 && bytes < 4096 * 96);
    assert.ok(allocations.length < 10 && Math.max(...allocations) <= 96 * 1024);
  } finally { vi.unstubAllGlobals(); }
});
