// The pieces the tree models are built of (city-tree-models.ts), in a model's own frame: one unit of height, x and z
// across, y up. Six-float vertices (x, y, z, r, g, b) in the instanced body format (shader-chunks.ts): a leaf vertex
// is (-shade, 0, 0) and takes the tree's leaf colour times its shade, a palette vertex (slot, -shade, 0) one of the
// tree's eight colours (TREE_SLOTS). No three.js.
import type { Point3 } from "../../../shared/layout/index.ts";

/** The tree's own palette slots: bark, its lighter mottle, blossom, bare twigs, a second leaf tone. */
export const TREE_SLOTS = { bark: 1, mottle: 2, blossom: 3, twig: 4, leaf: 5 } as const;
export type Paint = readonly [number, number, number];
export const leafPaint = (shade: number): Paint => [-shade, 0, 0];
export const slotPaint = (slot: number, shade: number): Paint => [slot, -shade, 0];

export class TreeMesh {
  private readonly data: number[] = [];

  get triangles(): number {
    return this.data.length / 18;
  }

  tri(a: Point3, b: Point3, c: Point3, pa: Paint, pb: Paint = pa, pc: Paint = pa): void {
    this.data.push(a[0], a[1], a[2], pa[0], pa[1], pa[2], b[0], b[1], b[2], pb[0], pb[1], pb[2], c[0], c[1], c[2], pc[0], pc[1], pc[2]);
  }

  result(): Float32Array {
    return new Float32Array(this.data);
  }
}

const sub = (a: Point3, b: Point3): Point3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Point3, b: Point3): Point3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Point3): Point3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** A tapered branch or trunk from `a` (radius `ra`) to `b` (radius `rb`), `sides` faces round, painted per side. */
export function limb(m: TreeMesh, a: Point3, b: Point3, ra: number, rb: number, sides: number, paint: (side: number) => Paint): void {
  const d = unit(sub(b, a)), ref: Point3 = Math.abs(d[1]) > .9 ? [1, 0, 0] : [0, 1, 0];
  const u = unit(cross(d, ref)), v = cross(d, u);
  const ring = (c: Point3, r: number): Point3[] => Array.from({ length: sides }, (_, i) => {
    const t = i * Math.PI * 2 / sides, cu = Math.cos(t) * r, sv = Math.sin(t) * r;
    return [c[0] + u[0] * cu + v[0] * sv, c[1] + u[1] * cu + v[1] * sv, c[2] + u[2] * cu + v[2] * sv];
  });
  const lo = ring(a, ra), hi = ring(b, rb);
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides, p = paint(i);
    m.tri(lo[i]!, lo[j]!, hi[j]!, p);
    m.tri(lo[i]!, hi[j]!, hi[i]!, p);
  }
}

const OCT: readonly Point3[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const OCT_FACES = [[0, 2, 4], [4, 2, 1], [1, 2, 5], [5, 2, 0], [0, 4, 3], [4, 1, 3], [1, 5, 3], [5, 0, 3]] as const;

export interface Clump {
  at: Point3;
  // Radii across and up.
  r: number;
  ry: number;
  // How much its corners wander (lumpiness), and the stream that moves them.
  lumps: number;
  // Shade of its lowest and highest corners.
  low: number;
  high: number;
}

/** A leaf clump: a lumpy ball, darker underneath. */
export function clump(m: TreeMesh, c: Clump, random: () => number): void {
  const shape = OCT, faces = OCT_FACES, paint = leafPaint;
  const corners = shape.map((p): Point3 => {
    const k = 1 + (random() - .5) * 2 * c.lumps;
    return [c.at[0] + p[0] * c.r * k, c.at[1] + p[1] * c.ry * k, c.at[2] + p[2] * c.r * k];
  });
  const shadeOf = (p: Point3): number => c.low + (c.high - c.low) * Math.max(0, Math.min(1, (p[1] - (c.at[1] - c.ry)) / (2 * c.ry)));
  for (const [a, b, d] of faces) {
    const pa = corners[a]!, pb = corners[b]!, pd = corners[d]!;
    m.tri(pa, pb, pd, paint(shadeOf(pa)), paint(shadeOf(pb)), paint(shadeOf(pd)));
  }
}
