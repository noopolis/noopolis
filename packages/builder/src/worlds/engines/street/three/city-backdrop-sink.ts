// Growing vertex buffers for the Amsterdam backdrop: six floats (x, y, z, r, g, b) with flat polygons cut by
// earcut, the ten-float facade vertices of its walls and the seven-float ground vertices (ground-shader.ts) in
// layers. Colours are 0 to 1, multiplied by a light factor the way city solids shade their faces.
import { ShapeUtils, Vector2 } from "three";
import { finishInk, roofInk, type RoofLay, type StreetCarPlacement, type TileProp } from "../../../shared/three/index.ts";
import type { AncientFinish, GardenFinish, Point2 } from "../../../shared/layout/index.ts";

export type Rgb = readonly [number, number, number];
export type Point3 = readonly [number, number, number];

export const rgb = (hex: string): Rgb => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

/** The colour as hex. */
export const hex = (color: Rgb): string => "#" + color.map((c) => Math.round(c * 255).toString(16).padStart(2, "0")).join("");

// A stable pseudo-random integer from a number, for variation without Math.random.
export const hashOf = (n: number): number => {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
};

// Light of a vertical face by its outward normal in x/z, close to the city solids' box shading.
export const wallLight = (nx: number, nz: number): number => 0.79 + 0.09 * nz + 0.07 * nx;

// A float array that doubles when full.
class Floats {
  data: Float32Array;
  private size = 0;

  constructor(capacity = 1 << 20) {
    this.data = new Float32Array(capacity);
  }

  get floats(): number {
    return this.size;
  }

  // Reserve contiguous space and return its offset in the current array.
  reserve(n: number): number {
    if (this.size + n > this.data.length) {
      let capacity = Math.max(n, this.data.length * 2);
      while (this.size + n > capacity) capacity *= 2;
      const grown = new Float32Array(capacity);
      grown.set(this.data);
      this.data = grown;
    }
    const at = this.size;
    this.size += n;
    return at;
  }

  room(n: number): [Float32Array, number] {
    const offset = this.reserve(n);
    return [this.data, offset];
  }

  // The floats written so far, as their own array.
  result(): Float32Array {
    return this.data.slice(0, this.size);
  }
}

// Ten-float facade vertices (facade-shader.ts): position, shaded colour, then along (bays), up, roof line and code.
export class FacadeSink extends Floats {
  vertex(x: number, y: number, z: number, [r, g, b]: Rgb, light: number, along: number, up: number, roof: number, code: number, finish?: AncientFinish | GardenFinish | number): void {
    const i = this.reserve(10), d = this.data;
    d[i] = x;
    d[i + 1] = y;
    d[i + 2] = z;
    d[i + 3] = finishInk(Math.min(1, r * light), finish);
    d[i + 4] = Math.min(1, g * light);
    d[i + 5] = Math.min(1, b * light);
    d[i + 6] = along;
    d[i + 7] = up;
    d[i + 8] = roof;
    d[i + 9] = code;
  }
}

// Triangles sharing a ground vertex share its terrain normal. Keep these samples for this tile only.
function tileNormals(sample: (x: number, z: number) => Point3): (x: number, z: number) => Point3 {
  const columns = new Map<number, Map<number, Point3>>();
  return (x, z) => {
    let column = columns.get(x);
    if (!column) columns.set(x, column = new Map());
    let normal = column.get(z);
    if (!normal) column.set(z, normal = sample(x, z));
    return normal;
  };
}

// Flat ground in layers drawn one after another (city-ground.ts): each piece names its layer, surface and the
// angle its bricks run along; when `normalAt` is provided (DEM terrain maps), each vertex carries a smooth 3D
// surface normal (10 floats) instead of 7 floats so terrain shades smoothly across triangles.
export class GroundSink {
  private readonly layers: (Floats | undefined)[];
  private readonly normalAt: ((x: number, z: number) => readonly [number, number, number]) | undefined;
  private readonly stride: number;
  private readonly capacity: number;

  constructor(layers: number, capacity = 1 << 10, normalAt?: (x: number, z: number) => readonly [number, number, number]) {
    this.layers = new Array(layers);
    this.capacity = capacity;
    this.normalAt = normalAt && tileNormals(normalAt);
    this.stride = normalAt ? 10 : 7;
  }

  vertex(layer: number, x: number, y: number, z: number, [r, g, b]: Rgb, surface: number, normal?: readonly [number, number, number]): void {
    const buffer = this.layers[layer] ??= new Floats(this.capacity);
    const i = buffer.reserve(this.stride), d = buffer.data;
    d[i] = x;
    d[i + 1] = y;
    d[i + 2] = z;
    d[i + 3] = r;
    d[i + 4] = g;
    d[i + 5] = b;
    d[i + 6] = surface;
    if (this.normalAt) {
      const n = normal ?? this.normalAt(x, z);
      d[i + 7] = n[0];
      d[i + 8] = n[1];
      d[i + 9] = n[2];
    }
  }

  triangle(layer: number, a: Point3, b: Point3, c: Point3, color: Rgb, surface: number): void {
    this.vertex(layer, a[0], a[1], a[2], color, surface);
    this.vertex(layer, b[0], b[1], b[2], color, surface);
    this.vertex(layer, c[0], c[1], c[2], color, surface);
  }

  // Four corners in order around the quad.
  quad(layer: number, a: Point3, b: Point3, c: Point3, d: Point3, color: Rgb, surface: number): void {
    this.triangle(layer, a, b, c, color, surface);
    this.triangle(layer, a, c, d, color, surface);
  }

  // A flat polygon at height y: the first ring is the outline, the others its holes.
  polygon(layer: number, rings: readonly (readonly Point2[])[], y: number, color: Rgb, surface: number): void {
    for (const [a, b, c] of triangulate(rings)) this.triangle(layer, [a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]], color, surface);
  }

  // Hands a layer's triangles over one by one and puts the convex pieces `cut` returns in their place (null keeps one).
  carve(layer: number, cut: (a: Point3, b: Point3, c: Point3) => readonly (readonly Point3[])[] | null): void {
    const from = this.layers[layer];
    if (!from) return;
    const { data } = from, size = this.stride * 3;
    this.layers[layer] = undefined;
    for (let i = 0; i < from.floats; i += size) {
      const point = (k: number): Point3 => [data[i + k * this.stride]!, data[i + k * this.stride + 1]!, data[i + k * this.stride + 2]!];
      const pieces = cut(point(0), point(1), point(2));
      if (!pieces) {
        const buffer = this.layers[layer] ??= new Floats(this.capacity), at = buffer.reserve(size);
        buffer.data.set(data.subarray(i, i + size), at);
        continue;
      }
      const color: Rgb = [data[i + 3]!, data[i + 4]!, data[i + 5]!], surface = data[i + 6]!;
      for (const piece of pieces) for (let k = 1; k + 1 < piece.length; k++) this.triangle(layer, piece[0]!, piece[k]!, piece[k + 1]!, color, surface);
    }
  }

  // The layers one after another, and the vertex each starts at, then the end.
  result(): { ground: Float32Array; layers: number[] } {
    const ground = new Float32Array(this.layers.reduce((sum, layer) => sum + (layer?.floats ?? 0), 0)), layers = [0];
    let at = 0;
    for (const layer of this.layers) {
      if (layer) {
        ground.set(layer.data.subarray(0, layer.floats), at);
        at += layer.floats;
      }
      layers.push(at / this.stride);
    }
    return { ground, layers };
  }
}

/** What a face is made of: a roof's cover, or the finish of a wall. */
export type FaceLay = RoofLay | AncientFinish | GardenFinish;

export class BackdropSink extends Floats {
  readonly landmarks: { start: number; model: Float32Array }[] = [];
  readonly props: TileProp[] = [];
  readonly cars: StreetCarPlacement[] = [];
  readonly city: string;

  constructor(capacity?: number, city = "") {
    super(capacity);
    this.city = city;
  }

  // A roof's vertex carries its cover and the way its plane lies (roof-cover-chunks.ts) in its colour, a wall's its finish.
  vertex(x: number, y: number, z: number, [r, g, b]: Rgb, light: number, lay?: FaceLay): void {
    const i = this.reserve(6), d = this.data;
    d[i] = x;
    d[i + 1] = y;
    d[i + 2] = z;
    if (typeof lay === "string") [d[i + 3], d[i + 4], d[i + 5]] = [finishInk(Math.min(1, r * light), lay), Math.min(1, g * light), Math.min(1, b * light)];
    else if (lay?.cover) [d[i + 3], d[i + 4], d[i + 5]] = roofInk([r * light, g * light, b * light], lay);
    else [d[i + 3], d[i + 4], d[i + 5]] = [Math.min(1, r * light), Math.min(1, g * light), Math.min(1, b * light)];
  }

  // Vertices already in this sink's six floats (a landmark's cached triangles), copied in whole.
  append(vertices: Float32Array): void {
    const [d, i] = this.room(vertices.length);
    d.set(vertices, i);
  }

  triangle(a: Point3, b: Point3, c: Point3, color: Rgb, light = 1, lay?: FaceLay): void {
    this.vertex(a[0], a[1], a[2], color, light, lay);
    this.vertex(b[0], b[1], b[2], color, light, lay);
    this.vertex(c[0], c[1], c[2], color, light, lay);
  }

  // A non-vertical face. Clipping can repeat a corner and earcut can leave a narrow
  // ear that rounds to a line in the uploaded buffer. Neither has a footprint.
  slope(a: Point3, b: Point3, c: Point3, color: Rgb, light = 1, lay?: FaceLay): void {
    const x = Math.fround(a[0]), z = Math.fround(a[2]);
    const area = (Math.fround(b[0]) - x) * (Math.fround(c[2]) - z) - (Math.fround(c[0]) - x) * (Math.fround(b[2]) - z);
    if (Math.abs(area) > 1e-8) this.triangle(a, b, c, color, light, lay);
  }

  // Four corners in order around the quad.
  quad(a: Point3, b: Point3, c: Point3, d: Point3, color: Rgb, light = 1, lay?: FaceLay): void {
    this.triangle(a, b, c, color, light, lay);
    this.triangle(a, c, d, color, light, lay);
  }

  // A flat polygon at height y: the first ring is the outline, the others its holes.
  polygon(rings: readonly (readonly Point2[])[], y: number, color: Rgb, light = 1): void {
    for (const [a, b, c] of triangulate(rings)) this.slope([a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]], color, light);
  }
}

// Triangles of a polygon with holes, as point triples.
export function triangulate(rings: readonly (readonly Point2[])[]): [Point2, Point2, Point2][] {
  const [outer, ...holes] = rings;
  if (!outer || outer.length < 3) return [];
  const contour = outer.map(([x, z]) => new Vector2(x, z));
  const inner = holes.filter((hole) => hole.length >= 3).map((hole) => hole.map(([x, z]) => new Vector2(x, z)));
  const faces = ShapeUtils.triangulateShape(contour, inner);
  const points: Point2[] = [...contour, ...inner.flat()].map(p => [p.x, p.y]);
  const triangles: [Point2, Point2, Point2][] = [];
  for (const [i = 0, j = 0, k = 0] of faces) triangles.push([points[i]!, points[j]!, points[k]!]);
  return triangles;
}
