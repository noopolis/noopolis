// The solid outline of a street prop, read from its own model: boxes by height, turned, scaled and leaned the way the
// tile draws it. The street bake and the full-area test use it to keep every body out of every other one.
import type { TileProp } from "../../../shared/three/index.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";

const SLAB = 0.15, BIN = 0.15, SAMPLE = 0.06, MERGE = 0.04;

type Box = readonly [x0: number, x1: number, y0: number, y1: number, z0: number, z1: number];
interface FlatBox { x: number; z: number; hx: number; hz: number; y0: number; y1: number }
export interface PlacedBody { readonly x: number; readonly z: number; readonly c: number; readonly s: number; readonly reach: number; readonly boxes: readonly FlatBox[] }

const outlines = new WeakMap<Float32Array, readonly Box[]>();

function outlineOf(vertices: Float32Array): readonly Box[] {
  let boxes = outlines.get(vertices);
  if (boxes) return boxes;
  const slabs = new Map<number, Map<number, [number, number]>>();
  const mark = (x: number, y: number, z: number): void => {
    const level = Math.floor(y / SLAB), bin = Math.floor(x / BIN);
    let bins = slabs.get(level);
    if (!bins) slabs.set(level, (bins = new Map()));
    const span = bins.get(bin);
    if (!span) bins.set(bin, [z, z]);
    else { span[0] = Math.min(span[0], z); span[1] = Math.max(span[1], z); }
  };
  for (let i = 0; i + 17 < vertices.length; i += 18) {
    const p = [0, 6, 12].map((k) => [vertices[i + k]!, vertices[i + k + 1]!, vertices[i + k + 2]!] as const);
    const [a, b, c] = p as [typeof p[number], typeof p[number], typeof p[number]];
    const edge = Math.max(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), Math.hypot(b[0] - c[0], b[1] - c[1], b[2] - c[2]), Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]));
    const n = Math.max(1, Math.ceil(edge / SAMPLE));
    for (let u = 0; u <= n; u++) for (let v = 0; u + v <= n; v++) {
      const w = n - u - v;
      mark((a[0] * u + b[0] * v + c[0] * w) / n, (a[1] * u + b[1] * v + c[1] * w) / n, (a[2] * u + b[2] * v + c[2] * w) / n);
    }
  }
  const out: Box[] = [];
  for (const [level, bins] of slabs) {
    let open: [number, number, number, number] | null = null, last = 0;
    for (const bin of [...bins.keys()].sort((a, b) => a - b)) {
      const [z0, z1] = bins.get(bin)!;
      if (open && bin === last + 1 && Math.abs(open[2] - z0) <= MERGE && Math.abs(open[3] - z1) <= MERGE) {
        open = [open[0], (bin + 1) * BIN, Math.min(open[2], z0), Math.max(open[3], z1)];
      } else {
        if (open) out.push([open[0], open[1], level * SLAB, (level + 1) * SLAB, open[2], open[3]]);
        open = [bin * BIN, (bin + 1) * BIN, z0, z1];
      }
      last = bin;
    }
    if (open) out.push([open[0], open[1], level * SLAB, (level + 1) * SLAB, open[2], open[3]]);
  }
  outlines.set(vertices, (boxes = out));
  return boxes;
}

/** The body of a prop where the tile stands it, in metres. */
export function placedBody(prop: TileProp): PlacedBody {
  const size = prop.scale * CITY_UNIT, along = size * ((prop.bob ? prop.lengthScale : prop.widthScale) ?? 1);
  const across = size * ((prop.bob ? prop.widthScale : undefined) ?? 1), lean = prop.roll ?? 0;
  const cl = Math.cos(lean), sl = Math.sin(lean), foot = prop.at[1] * CITY_UNIT;
  let reach = 0;
  const boxes = outlineOf(prop.near).map(([x0, x1, y0, y1, z0, z1]): FlatBox => {
    const y = (y0 + y1) / 2 * size, z = (z0 + z1) / 2 * across;
    const box = {
      x: (x0 + x1) / 2 * along, z: y * sl + z * cl, y0: foot + y0 * size, y1: foot + y1 * size,
      hx: (x1 - x0) / 2 * along, hz: (z1 - z0) / 2 * across * cl + Math.abs(sl) * (y1 - y0) / 2 * size,
    };
    reach = Math.max(reach, Math.hypot(Math.abs(box.x) + box.hx, Math.abs(box.z) + box.hz));
    return box;
  });
  return { x: prop.at[0] * CITY_UNIT, z: prop.at[2] * CITY_UNIT, c: Math.cos(prop.yaw), s: Math.sin(prop.yaw), reach, boxes };
}

/** Whether two bodies stand inside each other, or closer than `gap` metres. */
export function bodiesMeet(a: PlacedBody, b: PlacedBody, gap = 0): boolean {
  const dx = b.x - a.x, dz = b.z - a.z, reach = a.reach + b.reach + gap;
  if (dx * dx + dz * dz >= reach * reach) return false;
  // The other body's turn and place in this one's own frame.
  const c = a.c * b.c + a.s * b.s, s = a.c * b.s - a.s * b.c, ac = Math.abs(c), as = Math.abs(s);
  const ox = dx * a.c + dz * a.s, oz = dz * a.c - dx * a.s;
  for (const q of b.boxes) {
    const qx = ox + q.x * c - q.z * s, qz = oz + q.x * s + q.z * c;
    if (Math.hypot(qx, qz) - Math.hypot(q.hx, q.hz) >= a.reach + gap) continue;
    for (const p of a.boxes) {
      if (p.y0 >= q.y1 || q.y0 >= p.y1) continue;
      const x = qx - p.x, z = qz - p.z;
      if (Math.abs(x) >= p.hx + q.hx * ac + q.hz * as + gap || Math.abs(z) >= p.hz + q.hx * as + q.hz * ac + gap) continue;
      if (Math.abs(x * c + z * s) >= q.hx + p.hx * ac + p.hz * as + gap || Math.abs(z * c - x * s) >= q.hz + p.hx * as + p.hz * ac + gap) continue;
      return true;
    }
  }
  return false;
}

/** Bodies filed by place, so each one meets only its neighbours. */
export class BodyGrid {
  private readonly cells = new Map<string, PlacedBody[]>();
  private readonly cell: number;
  private widest = 0;

  constructor(cell = 4) { this.cell = cell; }

  add(body: PlacedBody): void {
    const key = `${Math.floor(body.x / this.cell)}_${Math.floor(body.z / this.cell)}`, list = this.cells.get(key);
    if (list) list.push(body); else this.cells.set(key, [body]);
    this.widest = Math.max(this.widest, body.reach);
  }

  /** The first body filed that this one meets. */
  meets(body: PlacedBody, gap = 0): PlacedBody | undefined {
    const n = Math.ceil((body.reach + this.widest + gap) / this.cell), ix = Math.floor(body.x / this.cell), iz = Math.floor(body.z / this.cell);
    for (let i = ix - n; i <= ix + n; i++) for (let j = iz - n; j <= iz + n; j++)
      for (const other of this.cells.get(`${i}_${j}`) ?? []) if (other !== body && bodiesMeet(body, other, gap)) return other;
    return undefined;
  }
}

/** A plain upright box as a body, `long` metres along its heading: a car, a tree trunk. */
export function boxBody(at: readonly [x: number, z: number], yaw: number, long: number, wide: number, foot: number, high: number): PlacedBody {
  return {
    x: at[0] * CITY_UNIT, z: at[1] * CITY_UNIT, c: Math.cos(yaw), s: Math.sin(yaw), reach: Math.hypot(long, wide) / 2,
    boxes: [{ x: 0, z: 0, hx: long / 2, hz: wide / 2, y0: foot, y1: foot + high }],
  };
}
