// A growing six-float vertex buffer (x, y, z, r, g, b) for the Amsterdam backdrop, with flat polygons cut by
// earcut. Colours are 0 to 1, multiplied by a light factor the way city solids shade their faces.
import { ShapeUtils, Vector2 } from "three";
import type { Point2 } from "../../../shared/layout/street-paths-graph.ts";

export type Rgb = readonly [number, number, number];
export type Point3 = readonly [number, number, number];

export const rgb = (hex: string): Rgb => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

// A stable pseudo-random integer from a number, for variation without Math.random.
export const hashOf = (n: number): number => {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
};

// Light of a vertical face by its outward normal in x/z, close to the city solids' box shading.
export const wallLight = (nx: number, nz: number): number => 0.79 + 0.09 * nz + 0.07 * nx;

export class BackdropSink {
  private data = new Float32Array(1 << 20);
  private size = 0;

  get floats(): number {
    return this.size;
  }

  vertex(x: number, y: number, z: number, [r, g, b]: Rgb, light: number): void {
    if (this.size + 6 > this.data.length) {
      const grown = new Float32Array(this.data.length * 2);
      grown.set(this.data);
      this.data = grown;
    }
    const d = this.data, i = this.size;
    d[i] = x;
    d[i + 1] = y;
    d[i + 2] = z;
    d[i + 3] = Math.min(1, r * light);
    d[i + 4] = Math.min(1, g * light);
    d[i + 5] = Math.min(1, b * light);
    this.size = i + 6;
  }

  triangle(a: Point3, b: Point3, c: Point3, color: Rgb, light = 1): void {
    this.vertex(a[0], a[1], a[2], color, light);
    this.vertex(b[0], b[1], b[2], color, light);
    this.vertex(c[0], c[1], c[2], color, light);
  }

  // Four corners in order around the quad.
  quad(a: Point3, b: Point3, c: Point3, d: Point3, color: Rgb, light = 1): void {
    this.triangle(a, b, c, color, light);
    this.triangle(a, c, d, color, light);
  }

  // A flat polygon at height y: the first ring is the outline, the others its holes.
  polygon(rings: readonly (readonly Point2[])[], y: number, color: Rgb, light = 1): void {
    for (const [a, b, c] of triangulate(rings)) this.triangle([a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]], color, light);
  }

  // The vertices written so far, as their own array.
  result(): Float32Array {
    return this.data.slice(0, this.size);
  }
}

// Triangles of a polygon with holes, as point triples.
export function triangulate(rings: readonly (readonly Point2[])[]): [Point2, Point2, Point2][] {
  const [outer, ...holes] = rings;
  if (!outer || outer.length < 3) return [];
  const contour = outer.map(([x, z]) => new Vector2(x, z));
  const inner = holes.filter((hole) => hole.length >= 3).map((hole) => hole.map(([x, z]) => new Vector2(x, z)));
  const points = [...contour, ...inner.flat()];
  const triangles: [Point2, Point2, Point2][] = [];
  for (const [i = 0, j = 0, k = 0] of ShapeUtils.triangulateShape(contour, inner)) {
    const a = points[i], b = points[j], c = points[k];
    if (a && b && c) triangles.push([[a.x, a.y], [b.x, b.y], [c.x, c.y]]);
  }
  return triangles;
}
