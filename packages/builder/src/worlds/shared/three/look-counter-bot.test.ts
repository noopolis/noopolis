import assert from "node:assert/strict";
import { test } from "vitest";
import { cityMesh, type MeshFace } from "./city-mesh.ts";
import { counterBot } from "./look-counter-bot.ts";

type V = readonly [number, number, number];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const corners = (face: MeshFace): V[] => face.points.map((p) => [p[0] ?? 0, p[1] ?? 0, p[2] ?? 0] as const);
const normal = (face: MeshFace): V => {
  const [a, b, c] = corners(face) as [V, V, V], n = cross(sub(b, a), sub(c, a)), l = Math.hypot(...n) || 1;
  return [n[0] / l, n[1] / l, n[2] / l];
};

// The span of a face along an axis of its plane, for an overlap test of two faces lying in one plane.
const span = (face: MeshFace, axis: V): [number, number] => {
  const values = corners(face).map((p) => dot(p, axis));
  return [Math.min(...values), Math.max(...values)];
};

/** Faces that lie in one plane and overlap: the GPU draws them in turn, and they flicker. */
function fighting(faces: readonly MeshFace[]): [number, number][] {
  const found: [number, number][] = [];
  for (let i = 0; i < faces.length; i++) for (let j = i + 1; j < faces.length; j++) {
    const a = faces[i]!, b = faces[j]!, n = normal(a);
    if (Math.abs(dot(n, normal(b))) < .9999 || Math.abs(dot(n, sub(corners(a)[0]!, corners(b)[0]!))) > 1e-5) continue;
    const u: V = Math.abs(n[1]) > .9 ? [1, 0, 0] : [0, 1, 0], v = cross(n, u);
    const overlap = [u, v].every((axis) => {
      const [a0, a1] = span(a, axis), [b0, b1] = span(b, axis);
      return Math.min(a1, b1) - Math.max(a0, b0) > 1e-5;
    });
    if (overlap) found.push([i, j]);
  }
  return found;
}

test("no two of Crema's faces share a plane, so its belly never flickers", () => {
  for (const near of [false, true]) {
    const m = cityMesh();
    counterBot(m, near);
    const pairs = fighting(m.faces);
    assert.deepEqual(pairs.map(([i, j]) => [m.faces[i]!.paint.css, m.faces[j]!.paint.css, normal(m.faces[i]!).map((v) => +v.toFixed(2)).join(" "), corners(m.faces[i]!).map((p) => p.map((v) => +v.toFixed(3)).join(" ")).join(" | "), corners(m.faces[j]!).map((p) => p.map((v) => +v.toFixed(3)).join(" ")).join(" | ")].join(" ; ")), [],
      (near ? "near" : "far") + " model has coplanar faces");
  }
});
