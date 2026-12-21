// Free-form shapes for the close-up people: a tube along any path (fingers, lips, brows, lash lines, seams, straps)
// and a loft whose rings ripple (cloth folds at a hem, a cuff or a knee). Both bake their light like `shell`.
import type { Material, MeshSink } from "./city-mesh.ts";
import { surfaceLight } from "./robot-body-geometry.ts";
import type { Point } from "../layout/index.ts";

/** One point of a tube's path: x, y, z and its radius there. */
export type TubePoint = readonly [number, number, number, number];
type Vec = [number, number, number];

const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: Vec): Vec => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

function quads(m: MeshSink, rings: readonly Point[][], paint: Material, shade: number, caps: boolean): void {
  const sides = rings[0]?.length ?? 0;
  for (let r = 1; r < rings.length; r++) {
    const a = rings[r - 1]!, b = rings[r]!;
    for (let j = 0; j < sides; j++) {
      const k = (j + 1) % sides, quad = [a[j]!, a[k]!, b[k]!, b[j]!];
      m.face(quad, paint, surfaceLight(quad[0]!, quad[1]!, quad[2]!) * shade);
    }
  }
  if (!caps) return;
  const first = rings[0], last = rings.at(-1);
  if (first) m.face([...first], paint, .8 * shade);
  if (last) m.face([...last].reverse(), paint, .95 * shade);
}

/**
 * A tube through a path, its rings square to the path and carried along it without twisting. `flat` squashes the
 * ring across the path's bend (a lip or a brow is wider than deep), `up` says which way that squash faces.
 */
export function tube(m: MeshSink, path: readonly TubePoint[], paint: Material, sides = 8, flat = 1, shade = 1, up: Vec = [1, 0, 0]): void {
  if (path.length < 2) return;
  const at = path.map(([x, y, z]): Vec => [x, y, z]);
  let u: Vec | undefined;
  const rings = path.map(([, , , r], i): Point[] => {
    const d = norm(sub(at[Math.min(i + 1, at.length - 1)]!, at[Math.max(i - 1, 0)]!));
    let side = u ? sub(u, d.map((v) => v * dot(u!, d)) as Vec) : cross(d, up);
    if (Math.hypot(...side) < 1e-6) side = cross(d, Math.abs(d[1]) < .9 ? [0, 1, 0] : [0, 0, 1]);
    u = norm(side);
    const w = cross(u, d), p = at[i]!;
    return Array.from({ length: sides }, (_, j): Point => {
      const a = 2 * Math.PI * j / sides, cu = Math.cos(a) * r, sw = Math.sin(a) * r * flat;
      return [p[0] + u![0] * cu + w[0] * sw, p[1] + u![1] * cu + w[1] * sw, p[2] + u![2] * cu + w[2] * sw];
    });
  });
  quads(m, rings, paint, shade, true);
}

/** One ring of a rippled loft along y: centre x, y, z, its depth (x) and width (z) radii, and how deep its folds go. */
export type FoldRing = readonly [number, number, number, number, number, number];

/** A loft along y whose rings ripple in `folds` waves around (cloth gathered at a hem or a waist), open at both ends. */
export function folded(m: MeshSink, rings: readonly FoldRing[], paint: Material, sides: number, folds: number, exponent = .85,
  shade = 1, phase = 0): void {
  const points = rings.map(([x, y, z, a, b, depth]) => Array.from({ length: sides }, (_, j): Point => {
    const t = 2 * Math.PI * j / sides, c = Math.cos(t), s = Math.sin(t), wave = 1 + depth * Math.sin(folds * t + phase);
    return [x + Math.sign(c) * Math.abs(c) ** exponent * a * wave, y, z + Math.sign(s) * Math.abs(s) ** exponent * b * wave];
  }));
  quads(m, points, paint, shade, false);
}
