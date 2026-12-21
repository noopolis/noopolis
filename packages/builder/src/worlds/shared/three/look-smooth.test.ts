import assert from "node:assert/strict";
import { test } from "vitest";
import { cityMesh, type CityMesh } from "./city-mesh.ts";
import { smoothLookMesh } from "./look-smooth.ts";

type P = readonly [number, number, number];
const GREY = [.6, .5, .4] as const;

function shape(triangles: readonly (readonly [P, P, P])[]): CityMesh {
  const mesh = cityMesh();
  for (const corners of triangles) for (const p of corners) mesh.vertices.push(...p, ...GREY);
  return mesh;
}
const normalAt = (mesh: CityMesh, i: number): P => {
  const n = mesh.normals;
  assert.ok(n);
  return [n[i * 3]!, n[i * 3 + 1]!, n[i * 3 + 2]!];
};

test("a rounded shell gets the normal of its surface, not of each facet", () => {
  const rows = 12, cols = 24, at = (i: number, j: number): P => {
    const th = Math.PI * i / rows, ph = 2 * Math.PI * j / cols;
    return [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)];
  };
  const triangles: [P, P, P][] = [];
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) triangles.push([at(i, j), at(i + 1, j), at(i + 1, j + 1)], [at(i, j), at(i + 1, j + 1), at(i, j + 1)]);
  const mesh = smoothLookMesh(shape(triangles)), v = mesh.vertices;
  for (let i = 0; i < v.length / 6; i++) {
    const n = normalAt(mesh, i), p: P = [v[i * 6]!, v[i * 6 + 1]!, v[i * 6 + 2]!], r = Math.hypot(...p);
    // Away from the poles a vertex's smooth normal points out from the centre, as the sphere's own does.
    if (Math.abs(p[1]) > .95) continue;
    assert.ok(Math.abs(Math.abs(n[0] * p[0] + n[1] * p[1] + n[2] * p[2]) / r - 1) < .02, "vertex " + i);
  }
});

test("a box keeps its creases and each face's light follows its own normal", () => {
  const c: P[] = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
  const quads = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [3, 7, 6, 2], [0, 4, 7, 3], [1, 2, 6, 5]] as const;
  const mesh = smoothLookMesh(shape(quads.flatMap(([a, b, d, e]) => [[c[a]!, c[b]!, c[d]!], [c[a]!, c[d]!, c[e]!]] as [P, P, P][])));
  for (let t = 0; t < mesh.vertices.length / 18; t++) {
    const own = normalAt(mesh, t * 3);
    for (let k = 1; k < 3; k++) assert.deepEqual(normalAt(mesh, t * 3 + k).map(x => Math.round(x * 1e5)), own.map(x => Math.round(x * 1e5)));
    // A flat face's light stays the light it was built with.
    assert.ok(Math.abs(mesh.vertices[t * 18 + 3]! - GREY[0]) < 1e-9, "face " + t);
  }
});
