// Pitched roofs over a backdrop building's footprint: one ridge along the long side of its smallest enclosing rectangle
// (a gabled house), or, over Amsterdam's deeper blocks, a row of parallel ridges across it, as the old city roofs its
// warehouses and double houses, each end wall rising in a row of gables. Plain geometry over footprint points.
import type { Point2 } from "../../../shared/layout/index.ts";
import { RoofCover } from "../../../shared/three/index.ts";
import { triangulate, type BackdropSink, type Rgb } from "./city-backdrop-sink.ts";

/** Roof ridges along (ux, uz): the middle ridge's place vc across, each slope's half width, eave and rise, and how
 *  many ridges stand side by side (one when left out). */
export interface Gable { ux: number; uz: number; vc: number; half: number; eave: number; rise: number; count?: number;
  coping?: (sink: BackdropSink, rings: readonly (readonly Point2[])[], roof: Gable) => void;
}

// The smallest rectangle round a footprint, turned so u runs along its long side: the axis, the span across and its middle.
function longAxis(outer: readonly Point2[]): { ux: number; uz: number; half: number; vc: number } | undefined {
  let best: { ux: number; uz: number; u: number; v: number; vc: number; size: number } | undefined;
  for (let i = 0; i < outer.length; i++) {
    const a = outer[i]!, b = outer[(i + 1) % outer.length]!, length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 1e-6) continue;
    const ux = (b[0] - a[0]) / length, uz = (b[1] - a[1]) / length;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, z] of outer) {
      const u = x * ux + z * uz, v = -x * uz + z * ux;
      [u0, u1, v0, v1] = [Math.min(u0, u), Math.max(u1, u), Math.min(v0, v), Math.max(v1, v)];
    }
    const size = (u1 - u0) * (v1 - v0);
    if (!best || size < best.size) best = { ux, uz, u: u1 - u0, v: v1 - v0, vc: (v0 + v1) / 2, size };
  }
  if (!best) return undefined;
  const along = best.u >= best.v;
  const ux = along ? best.ux : -best.uz, uz = along ? best.uz : best.ux;
  const half = (along ? best.v : best.u) / 2;
  let vc = best.vc;
  if (!along) {
    let low = Infinity, high = -Infinity;
    for (const [x, z] of outer) { const v = -x * uz + z * ux; [low, high] = [Math.min(low, v), Math.max(high, v)]; }
    vc = (low + high) / 2;
  }
  return { ux, uz, half, vc };
}

/** The ridge of a gabled house along the long side of its smallest enclosing rectangle. */
export function gableOf(outer: readonly Point2[], top: number, floor: number, steep = false, lowPitch = false): Gable | undefined {
  const axis = longAxis(outer);
  if (!axis) return undefined;
  const { ux, uz, vc, half } = axis;
  const rise = lowPitch
    ? Math.min(0.38 * half, 1.35, (top - floor) * 0.25)
    : steep ? Math.min(1.15 * half, (top - floor) * 0.45) : Math.min(1.15 * half, 1.8, (top - floor) * 0.4);
  return rise > 0.2 && half > 0.3 ? { ux, uz, vc, half, eave: top - rise, rise } : undefined;
}

// The width one ridge of a row covers, in units.
const ROW_SPAN = 4.6;
/** A row of parallel ridges over a block too deep for one: as many as fit about ROW_SPAN apart, eaves on both long walls. */
export function ridgesOf(outer: readonly Point2[], top: number, floor: number): Gable | undefined {
  const axis = longAxis(outer);
  if (!axis) return undefined;
  const count = Math.max(2, Math.round(2 * axis.half / ROW_SPAN)), half = axis.half / count;
  const rise = Math.min(1.15 * half, 1.8, (top - floor) * 0.35);
  return rise > 0.2 ? { ...axis, half, eave: top - rise, rise, count } : undefined;
}

const across = (g: Gable, x: number, z: number): number => -x * g.uz + z * g.ux;

/** The roof's height over a point of the footprint. */
export function ridgeHeight(g: Gable, x: number, z: number): number {
  const v = across(g, x, z);
  const count = g.count ?? 1;
  if (count === 1) return g.eave + g.rise * Math.max(0, 1 - Math.abs(v - g.vc) / g.half);
  const local = Math.min(Math.max(v - g.vc + g.half * count, 0), 2 * g.half * count), m = local % (2 * g.half);
  return g.eave + g.rise * Math.max(0, 1 - Math.abs(m - g.half) / g.half);
}

// Where the slopes meet across the footprint: every ridge and every valley between two.
function folds({ vc, half, count = 1 }: Gable): number[] {
  return count === 1 ? [vc] : Array.from({ length: 2 * count - 1 }, (_, k) => vc - half * count + (k + 1) * half);
}

/** An edge, split where it crosses a ridge or a valley, so the wall top follows each gable. */
export function splitAtFolds(g: Gable | undefined, a: Point2, b: Point2): Point2[] {
  if (!g) return [a, b];
  const va = across(g, a[0], a[1]), vb = across(g, b[0], b[1]), out: Point2[] = [a];
  const cuts = folds(g).filter((f) => (va - f) * (vb - f) < 0).map((f) => (va - f) / ((va - f) - (vb - f))).sort((p, q) => p - q);
  for (const t of cuts) out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  out.push(b);
  return out;
}

// The part of a convex polygon on the side of the line v = at where `side` * (v - at) >= 0.
function clip(points: readonly Point2[], g: Gable, at: number, side: number): Point2[] {
  const out: Point2[] = [];
  const s = (p: Point2): number => side * (across(g, p[0], p[1]) - at);
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!, b = points[(i + 1) % points.length]!, sa = s(a), sb = s(b);
    if (sa >= 0) out.push(a);
    if ((sa >= 0) !== (sb >= 0)) {
      const t = sa / (sa - sb);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

/** The slopes over a footprint: each of its triangles cut along the folds, its corners lifted onto the roof. */
export function drawRidges(sink: BackdropSink, rings: readonly (readonly Point2[])[], g: Gable, color: Rgb): void {
  const cuts = folds(g);
  g.coping?.(sink, rings, g);
  for (const triangle of triangulate(rings))
    for (let k = cuts.length; k >= 0; k--) {
      // Between two folds, from the far side: odd bands slope down away from their ridge (side +1 in one gable).
      let part: readonly Point2[] = triangle;
      if (k > 0) part = clip(part, g, cuts[k - 1]!, 1);
      if (k < cuts.length) part = clip(part, g, cuts[k]!, -1);
      const side = k % 2 ? 1 : -1, light = 0.9 + side * (0.08 * g.ux - 0.06 * g.uz);
      const tilt = g.rise / Math.max(g.half, 1e-4);
      const lay = g.coping ? { cover: RoofCover.pantile, gx: side * g.uz * tilt, gz: -side * g.ux * tilt } : undefined;
      for (let i = 1; i + 1 < part.length; i++) {
        const [a, b, c] = [part[0]!, part[i]!, part[i + 1]!];
        sink.triangle([a[0], ridgeHeight(g, a[0], a[1]), a[1]], [b[0], ridgeHeight(g, b[0], b[1]), b[1]],
          [c[0], ridgeHeight(g, c[0], c[1]), c[1]], color, light, lay);
      }
    }
}

/** A pyramid roof (a spire or a turret): its apex over (x, z), its eave and rise. */
export interface Spire { x: number; z: number; eave: number; rise: number }

/** A spire over a part's footprint: the apex over the middle of its corners, as steep as a tower's. */
export function spireOf(outer: readonly Point2[], top: number, floor: number, size: number): Spire | undefined {
  let x = 0, z = 0;
  for (const p of outer) [x, z] = [x + p[0] / outer.length, z + p[1] / outer.length];
  const rise = Math.min((top - floor) * 0.45, 6 * Math.sqrt(size / Math.PI));
  return rise > 0.2 ? { x, z, eave: top - rise, rise } : undefined;
}
