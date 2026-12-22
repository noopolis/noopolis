// Rays against a posed garment or body through a small box tree, so that a ray tests only the triangles near it.
import type { Vector3 } from "three";

export type Tri = readonly [number, number, number];
const LEAF = 4;

/** Calls back with the distance of every triangle (of either side) a ray of length `reach` meets. */
export type CastRay = (origin: Vector3, dir: Vector3, reach: number, met: (distance: number, tri: number) => void) => void;

export function rayCaster(verts: readonly Vector3[], tris: readonly Tri[]): CastRay {
  const n = tris.length, p = new Float64Array(n * 9), low = new Float64Array(n * 3), high = new Float64Array(n * 3), order = Uint32Array.from(tris.keys());
  for (let t = 0; t < n; t++) {
    const [a, b, c] = tris[t]!, va = verts[a]!, vb = verts[b]!, vc = verts[c]!, i = t * 9, j = t * 3;
    p[i] = va.x; p[i + 1] = va.y; p[i + 2] = va.z;
    p[i + 3] = vb.x - va.x; p[i + 4] = vb.y - va.y; p[i + 5] = vb.z - va.z;
    p[i + 6] = vc.x - va.x; p[i + 7] = vc.y - va.y; p[i + 8] = vc.z - va.z;
    low[j] = Math.min(va.x, vb.x, vc.x); low[j + 1] = Math.min(va.y, vb.y, vc.y); low[j + 2] = Math.min(va.z, vb.z, vc.z);
    high[j] = Math.max(va.x, vb.x, vc.x); high[j + 1] = Math.max(va.y, vb.y, vc.y); high[j + 2] = Math.max(va.z, vb.z, vc.z);
  }
  // Each node: its box, then first and count for a leaf, or the second child and 0 (the first child follows its parent).
  const boxes: number[] = [], links: number[] = [];
  const build = (from: number, to: number): void => {
    const node = links.length / 2;
    let axis = 0, widest = 0, middle = 0;
    for (let x = 0; x < 3; x++) {
      let lo = Infinity, hi = -Infinity;
      for (let k = from; k < to; k++) { const j = order[k]! * 3 + x; if (low[j]! < lo) lo = low[j]!; if (high[j]! > hi) hi = high[j]!; }
      boxes.push(lo, hi);
      if (hi - lo > widest) { axis = x; widest = hi - lo; middle = lo + hi; }
    }
    links.push(from, to - from);
    if (to - from <= LEAF) return;
    let half = from;
    for (let k = from; k < to; k++) {
      const t = order[k]!;
      if (low[t * 3 + axis]! + high[t * 3 + axis]! < middle) { order[k] = order[half]!; order[half++] = t; }
    }
    if (half === from || half === to) half = (from + to) >> 1;
    build(from, half);
    links[node * 2] = links.length / 2; links[node * 2 + 1] = 0;
    build(half, to);
  };
  if (n) build(0, n);
  const box = Float64Array.from(boxes), link = Uint32Array.from(links), stack: number[] = [];
  const meets = (node: number, o: Vector3, ix: number, iy: number, iz: number, reach: number): boolean => {
    const i = node * 6, x0 = (box[i]! - o.x) * ix, x1 = (box[i + 1]! - o.x) * ix, y0 = (box[i + 2]! - o.y) * iy, y1 = (box[i + 3]! - o.y) * iy;
    const z0 = (box[i + 4]! - o.z) * iz, z1 = (box[i + 5]! - o.z) * iz;
    const near = Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), 0), far = Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), reach);
    return near <= far + 1e-9;
  };
  return (o, d, reach, met) => {
    const inverse = (v: number): number => 1 / (Math.abs(v) < 1e-12 ? 1e-12 : v), ix = inverse(d.x), iy = inverse(d.y), iz = inverse(d.z);
    let top = 0;
    if (n) stack[top++] = 0;
    while (top) {
      const node = stack[--top]!;
      if (!meets(node, o, ix, iy, iz, reach)) continue;
      const first = link[node * 2]!, count = link[node * 2 + 1]!;
      if (!count) { stack[top++] = first; stack[top++] = node + 1; continue; }
      for (let k = first; k < first + count; k++) {
        const t = order[k]!, i = t * 9, bx = p[i + 3]!, by = p[i + 4]!, bz = p[i + 5]!, cx = p[i + 6]!, cy = p[i + 7]!, cz = p[i + 8]!;
        const hx = d.y * cz - d.z * cy, hy = d.z * cx - d.x * cz, hz = d.x * cy - d.y * cx, det = bx * hx + by * hy + bz * hz;
        if (Math.abs(det) < 1e-14) continue;
        const sx = o.x - p[i]!, sy = o.y - p[i + 1]!, sz = o.z - p[i + 2]!, u = (sx * hx + sy * hy + sz * hz) / det;
        if (u < 0 || u > 1) continue;
        const qx = sy * bz - sz * by, qy = sz * bx - sx * bz, qz = sx * by - sy * bx, w = (d.x * qx + d.y * qy + d.z * qz) / det;
        if (w < 0 || u + w > 1) continue;
        const at = (cx * qx + cy * qy + cz * qz) / det;
        if (at >= 0 && at <= reach) met(at, t);
      }
    }
  };
}
