// Sculptural solids for statues: tapered limbs, curved parallel-transport tubes, lofted anatomical forms and drapery,
// ellipsoid heads. Local metres: x forward, y up, z to the figure's right. Faces go to a sink (a house's solids, or a
// metre frame of a cutaway), so a statue is part of the static mesh it stands in and adds no draw call.
import type { Material } from "../../../shared/layout/index.ts";

export type V3 = readonly [number, number, number];
export interface StatueSink { face(points: V3[], paint: Material, light?: number): void }

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
// Rings run counter-clockwise seen from along the axis, so cross(edge, up) points outward. Key sun from front-above-right
// with a soft cool fill from the opposite side so sculptural relief reads cleanly in close views.
const SUN = unit([.52, .76, .38]);
const FILL = unit([-.35, .25, -.9]);
const lit = (n: V3, shade = 1): number => {
  const key = Math.max(0, dot(n, SUN));
  const fill = Math.max(0, dot(n, FILL));
  return Math.min(1.12, Math.max(.36, (.48 + .44 * key + .14 * fill) * shade));
};

function quad(s: StatueSink, p: V3[], paint: Material, shade = 1): void {
  const n = unit(cross(sub(p[1]!, p[0]!), sub(p[3] ?? p[2]!, p[0]!)));
  s.face(p, paint, lit(n, shade));
}

/** A ring of `sides` points around `c` in the plane spanned by u and v, with radii (ru, rv). */
const ring = (c: V3, u: V3, v: V3, ru: number, rv: number, sides: number, turn = 0): V3[] =>
  Array.from({ length: sides }, (_, i) => {
    const a = turn + (i / sides) * Math.PI * 2;
    return add(c, add(scale(u, Math.cos(a) * ru), scale(v, Math.sin(a) * rv)));
  });

function bridge(s: StatueSink, lo: V3[], hi: V3[], paint: Material, shade = 1): void {
  for (let i = 0; i < lo.length; i++) {
    const j = (i + 1) % lo.length;
    quad(s, [lo[i]!, lo[j]!, hi[j]!, hi[i]!], paint, shade);
  }
}

/** Bridge an arbitrary sequence of same-length rings with outward normals and optional end caps. */
export function sculptRings(s: StatueSink, rings: readonly (readonly V3[])[], paint: Material, capLo = true, capHi = true, shade = 1): void {
  for (let k = 1; k < rings.length; k++) bridge(s, rings[k - 1]! as V3[], rings[k]! as V3[], paint, shade);
  const first = rings[0], last = rings.at(-1);
  if (capLo && first && first.length >= 3) s.face([...first].reverse(), paint, .62 * shade);
  if (capHi && last && last.length >= 3) s.face([...last], paint, 1.02 * shade);
}

/** A curved tube swept along 3D stations [x, y, z, ru, rv?] using a twist-free parallel-transport frame. */
export function sculptTube(
  s: StatueSink,
  stations: readonly (readonly [number, number, number, number, number?])[],
  paint: Material,
  sides = 8,
  capLo = true,
  capHi = true,
  shade = 1,
): void {
  if (stations.length < 2) return;
  const pts = stations.map(([x, y, z]): V3 => [x, y, z]);
  const tangents = pts.map((p, i): V3 => {
    const prev = pts[Math.max(0, i - 1)]!, next = pts[Math.min(pts.length - 1, i + 1)]!;
    return unit(sub(next, prev));
  });
  const t0 = tangents[0]!;
  const ref: V3 = Math.abs(t0[1]) > .88 ? [1, 0, 0] : [0, 1, 0];
  let u = unit(cross(t0, ref));
  let v = unit(cross(t0, u));
  const rings: V3[][] = [];
  for (let i = 0; i < stations.length; i++) {
    const t = tangents[i]!;
    if (i > 0) {
      const proj = sub(u, scale(t, dot(u, t)));
      u = Math.hypot(proj[0], proj[1], proj[2]) > 1e-5 ? unit(proj) : unit(cross(t, Math.abs(t[1]) > .88 ? [1, 0, 0] : [0, 1, 0]));
      v = unit(cross(t, u));
    }
    const ru = stations[i]![3], rv = stations[i]![4] ?? ru;
    rings.push(ring(pts[i]!, u, v, ru, rv, sides));
  }
  sculptRings(s, rings, paint, capLo, capHi, shade);
}

/** A tapered prism from point a (radius r0) to point b (radius r1): a limb, a horse's leg, a sceptre. */
export function limb(s: StatueSink, a: V3, b: V3, r0: number, r1: number, paint: Material, sides = 6): void {
  const d = unit(sub(b, a)), up: V3 = Math.abs(d[1]) > .9 ? [1, 0, 0] : [0, 1, 0];
  const u = unit(cross(d, up)), v = unit(cross(d, u));
  const lo = ring(a, u, v, r0, r0, sides), hi = ring(b, u, v, r1, r1, sides);
  bridge(s, lo, hi, paint);
  s.face(hi, paint, 1.04);
}

/** A body or robe lofted through horizontal ellipses: [height, half depth (x), half width (z), centre x, centre z]. */
export function loft(s: StatueSink, sections: readonly (readonly [number, number, number, number?, number?])[], paint: Material, sides = 10): void {
  const rings = sections.map(([y, rx, rz, cx = 0, cz = 0]) => ring([cx, y, cz], [1, 0, 0], [0, 0, -1], rx, rz, sides));
  for (let k = 1; k < rings.length; k++) bridge(s, rings[k - 1]!, rings[k]!, paint);
  const first = rings[0], last = rings.at(-1);
  if (first) s.face(first, paint, .7);
  if (last) s.face(last, paint, 1.04);
}

/** An ellipsoid: a head, a cushion. Radii (x, y, z). */
export function ball(s: StatueSink, c: V3, rx: number, ry: number, rz: number, paint: Material, sides = 8): void {
  const rows = [-.92, -.5, 0, .5, .92];
  loft(s, rows.map((t): [number, number, number, number, number] => [c[1] + t * ry, rx * Math.sqrt(1 - t * t), rz * Math.sqrt(1 - t * t), c[0], c[2]]), paint, sides);
}

/** A flat band between two edges (a fold, a sash, a pteryx). */
export function band(s: StatueSink, a0: V3, a1: V3, b0: V3, b1: V3, paint: Material, shade = 1): void {
  quad(s, [a0, a1, b1, b0], paint, shade);
}

/** A block, axis aligned, from its low corner (x0, y0, z0) to its size. */
export function block(s: StatueSink, x0: number, y0: number, z0: number, sx: number, sy: number, sz: number, paint: Material, shade = 1): void {
  const [x1, y1, z1] = [x0 + sx, y0 + sy, z0 + sz];
  const f = (p: V3[]): void => quad(s, p.reverse(), paint, shade);
  f([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]]);
  f([[x1, y0, z1], [x0, y0, z1], [x0, y1, z1], [x1, y1, z1]]);
  f([[x0, y0, z1], [x0, y0, z0], [x0, y1, z0], [x0, y1, z1]]);
  f([[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]]);
  f([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]]);
}
