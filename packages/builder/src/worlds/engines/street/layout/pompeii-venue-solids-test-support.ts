// The drawn stone of a venue as triangles in a grid: what lies under or over a point, and what a body walks into.
import type { MeshFace } from "../../../shared/layout/index.ts";
import type { Point3 } from "./street-path-types.ts";

type Tri = readonly [Point3, Point3, Point3];
export interface Stone {
  /** The heights of every surface over or under a point of the ground plan, lowest first. Upright faces have none. */
  heights(x: number, z: number): number[];
  /** Does the short line between two points run through a face? */
  crossed(from: Point3, to: Point3): boolean;
}

export function stoneOf(faces: Iterable<MeshFace>, cell = 1): Stone {
  const grid = new Map<string, Tri[]>();
  const point = (p: readonly number[]): Point3 => [p[0] ?? 0, p[1] ?? 0, p[2] ?? 0];
  for (const face of faces) for (let i = 2; i < face.points.length; i++) {
    const tri: Tri = [point(face.points[0]!), point(face.points[i - 1]!), point(face.points[i]!)], xs = tri.map((p) => p[0]), zs = tri.map((p) => p[2]);
    for (let gx = Math.floor(Math.min(...xs) / cell); gx <= Math.floor(Math.max(...xs) / cell); gx++)
      for (let gz = Math.floor(Math.min(...zs) / cell); gz <= Math.floor(Math.max(...zs) / cell); gz++) {
        const key = `${gx},${gz}`, list = grid.get(key);
        if (list) list.push(tri); else grid.set(key, [tri]);
      }
  }
  const near = (x: number, z: number): readonly Tri[] => grid.get(`${Math.floor(x / cell)},${Math.floor(z / cell)}`) ?? [];
  return {
    heights(x, z) {
      const out: number[] = [];
      for (const [a, b, c] of near(x, z)) {
        const det = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
        if (Math.abs(det) < 1e-9) continue;
        const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / det, v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / det;
        if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) out.push(u * a[1] + v * b[1] + (1 - u - v) * c[1]);
      }
      return out.sort((m, n) => m - n);
    },
    crossed(from, to) {
      const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]] as const;
      const seen = new Set([...near(from[0], from[2]), ...near(to[0], to[2])]);
      for (const [a, b, c] of seen) {
        const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const, v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const;
        const p = [d[1] * v[2] - d[2] * v[1], d[2] * v[0] - d[0] * v[2], d[0] * v[1] - d[1] * v[0]] as const, det = u[0] * p[0] + u[1] * p[1] + u[2] * p[2];
        if (Math.abs(det) < 1e-10) continue;
        const s = [from[0] - a[0], from[1] - a[1], from[2] - a[2]] as const, m = (s[0] * p[0] + s[1] * p[1] + s[2] * p[2]) / det;
        const q = [s[1] * u[2] - s[2] * u[1], s[2] * u[0] - s[0] * u[2], s[0] * u[1] - s[1] * u[0]] as const, n = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det;
        const k = (v[0] * q[0] + v[1] * q[1] + v[2] * q[2]) / det;
        if (m >= 0 && n >= 0 && m + n <= 1 && k >= 0 && k <= 1) return true;
      }
      return false;
    },
  };
}
