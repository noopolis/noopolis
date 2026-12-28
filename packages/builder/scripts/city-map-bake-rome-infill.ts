// Parcels out the ground the streets, blocks and gardens of the AD 320 Esquiline leave open: courtyard houses and insulae
// near a street, workshops with their yards, walled kitchen gardens and paved yards behind them, with a path of about
// 1.5 m left between two plots. Laid last and appended after everything, so no earlier building, cover or tree moves.
// The plots are typical, not attested: none carries a name.
import { CITY_UNIT, type BarrierKind } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { pointInPolygon, type P } from "./city-map-geometry.ts";
import { courtyardRings, metres, rectRing, type RawBuilding } from "./city-map-bake-rome-monuments.ts";
import type { RawCover, RawWay } from "./city-map-bake-rome-streets.ts";

export interface RawBarrier { kind: BarrierKind; points: P[] }
export interface Infill { buildings: RawBuilding[]; covers: RawCover[]; barriers: RawBarrier[] }

/** Plot sizes in metres, the largest first, each with the free ground kept round it. */
const PLOTS: readonly (readonly [w: number, d: number, clearM: number])[] = [[30, 23, 1.6], [23, 16, 1.5], [16, 11, 1.4], [11, 8, 1.3]];
const CELL = 0.5;
/** How far round the foot of a door nothing is laid (m). */
const OPEN_M = 9;

/** The free ground as a raster of half-unit cells, with each cell's distance (units) to the nearest thing. */
export class Ground {
  readonly left: number;
  readonly near: number;
  readonly cols: number;
  readonly rows: number;
  private readonly taken: Uint8Array;
  readonly distance: Float32Array;
  constructor(left: number, near: number, right: number, far: number) {
    this.left = left;
    this.near = near;
    this.cols = Math.ceil((right - left) / CELL);
    this.rows = Math.ceil((far - near) / CELL);
    this.taken = new Uint8Array(this.cols * this.rows);
    this.distance = new Float32Array(this.cols * this.rows);
  }
  at(i: number, j: number): P { return [this.left + (i + 0.5) * CELL, this.near + (j + 0.5) * CELL]; }
  cellOf([x, z]: P): number { return Math.floor((z - this.near) / CELL) * this.cols + Math.floor((x - this.left) / CELL); }
  private each(ring: readonly P[], pad: number, mark: (cell: number, at: P) => void): void {
    const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
    const from = (v: number, origin: number): number => Math.max(0, Math.floor((v - pad - origin) / CELL));
    const i1 = Math.min(this.cols - 1, Math.ceil((Math.max(...xs) + pad - this.left) / CELL)), j1 = Math.min(this.rows - 1, Math.ceil((Math.max(...zs) + pad - this.near) / CELL));
    for (let j = from(Math.min(...zs), this.near); j <= j1; j++) for (let i = from(Math.min(...xs), this.left); i <= i1; i++) mark(j * this.cols + i, this.at(i, j));
  }
  /** Outside the area nothing is laid. */
  keepOnly(areas: readonly (readonly P[])[]): void {
    this.taken.fill(1);
    for (const ring of areas) this.each(ring, 0, (cell, at) => { if (pointInPolygon(at, ring)) this.taken[cell] = 0; });
  }
  take(ring: readonly P[]): void { this.each(ring, 0, (cell, at) => { if (pointInPolygon(at, ring)) this.taken[cell] = 1; }); }
  takeLine(points: readonly P[], half: number): void {
    points.slice(1).forEach((b, i) => this.each([points[i]!, b], half, (cell, at) => { if (toSegment(at, points[i]!, b) < half) this.taken[cell] = 1; }));
  }
  /** Whether a turned rectangle of w by d units about a point is open ground, its rim looked at first. */
  free(x: number, z: number, w: number, d: number, deg: number): boolean {
    const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), nu = Math.ceil(w / (CELL * 0.8)), nv = Math.ceil(d / (CELL * 0.8));
    const open = (i: number, j: number): boolean => {
      const u = (i / nu - 0.5) * w, v = (j / nv - 0.5) * d;
      const col = Math.floor((x + u * c - v * s - this.left) / CELL), row = Math.floor((z + u * s + v * c - this.near) / CELL);
      return col >= 0 && row >= 0 && col < this.cols && row < this.rows && !this.taken[row * this.cols + col];
    };
    for (let i = 0; i <= nu; i++) if (!open(i, 0) || !open(i, nv)) return false;
    for (let j = 0; j <= nv; j++) if (!open(0, j) || !open(nu, j)) return false;
    for (let j = 1; j < nv; j++) for (let i = 1; i < nu; i++) if (!open(i, j)) return false;
    return true;
  }
  /** Two sweeps of a chamfer distance. */
  measure(): void {
    const { distance: d, cols, rows } = this, diagonal = Math.SQRT2 * CELL;
    d.forEach((_, i) => { d[i] = this.taken[i] ? 0 : 1e6; });
    const sweep = (cell: number, i: number, back: number, side: number): void => {
      const row = cell - back * cols, inRow = row >= 0 && row < d.length;
      if (i - side >= 0 && i - side < cols) d[cell] = Math.min(d[cell]!, d[cell - side]! + CELL, inRow ? d[row - side]! + diagonal : 1e6);
      if (inRow) d[cell] = Math.min(d[cell]!, d[row]! + CELL, i + side >= 0 && i + side < cols ? d[row + side]! + diagonal : 1e6);
    };
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) sweep(j * cols + i, i, 1, 1);
    for (let j = rows - 1; j >= 0; j--) for (let i = cols - 1; i >= 0; i--) sweep(j * cols + i, i, -1, -1);
  }
}

export function toSegment(p: P, a: P, b: P): number {
  const dx = b[0] - a[0], dz = b[1] - a[1], long = dx * dx + dz * dz;
  const t = long ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / long)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz);
}
/** A number from 0 to 1 that follows from the place alone. */
function chance(x: number, z: number, salt: number): number {
  const s = Math.sin(x * 12.9898 + z * 78.233 + salt * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

/** The wall round a plot, broken by a gate on the side that faces the nearest street; short pieces follow the slope. */
function plotWall(cx: number, cz: number, w: number, d: number, deg: number, streetAt: (p: P) => number): RawBarrier[] {
  const ring = rectRing(cx, cz, w - 0.4, d - 0.4, deg), mids = ring.map((a, i): P => [(a[0] + ring[(i + 1) % 4]![0]) / 2, (a[1] + ring[(i + 1) % 4]![1]) / 2]);
  const gate = mids.reduce((best, p, i) => (streetAt(p) < streetAt(mids[best]!) ? i : best), 0);
  const start = ring[(gate + 1) % 4]!, end = ring[gate]!, side = Math.hypot(start[0] - end[0], start[1] - end[1]), half = metres(0.9) / side;
  const on = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const corners = [on(end, start, 0.5 + half), start, ring[(gate + 2) % 4]!, ring[(gate + 3) % 4]!, end, on(end, start, 0.5 - half)];
  const points = corners.flatMap((a, i): P[] => {
    const b = corners[i + 1];
    if (!b) return [a];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4.5));
    return Array.from({ length: n }, (_, k) => on(a, b, k / n));
  });
  return [{ kind: "wall", points }];
}

/** The yards, gardens and walls laid before a later district: what it stands on gives way, a yard in its own slot. */
export function yieldPlots(plots: Infill, newest: readonly RawBuilding[], ways: readonly RawWay[], overlap: (a: P[][], b: P[][]) => number): Infill {
  const boxOf = (ring: readonly P[]): readonly number[] => [Math.min(...ring.map((p) => p[0])), Math.max(...ring.map((p) => p[0])), Math.min(...ring.map((p) => p[1])), Math.max(...ring.map((p) => p[1]))];
  const houses = newest.map((b) => ({ rings: b.rings, box: boxOf(b.rings[0]!) }));
  const gone = (points: readonly P[]): boolean => {
    const [l, r, n, f] = boxOf(points) as [number, number, number, number];
    return houses.some(({ rings, box }) => box[0]! < r && box[1]! > l && box[2]! < f && box[3]! > n && (overlap([[...points]], rings) > 0.0005 || points.some((p) => pointInPolygon(p, rings[0]!))))
      || ways.some((w) => w.points.some((b, i) => i > 0 && points.some((p) => toSegment(p, w.points[i - 1]!, b) < metres((w.widthM ?? 7) / 2 + 0.3))));
  };
  return { ...plots, covers: plots.covers.map((c) => (gone(c.rings[0]!) ? { ...c, ghost: true } : c)), barriers: plots.barriers.filter((b) => !gone(b.points)) };
}

/** Fills the open ground of `areas` round everything that stands. */
export function buildInfill(areas: readonly (readonly P[])[], standing: readonly RawBuilding[], covers: readonly RawCover[], ways: readonly RawWay[], water: readonly P[][][],
  /** The district its yards and gardens belong to. */
  district: Pick<RawCover, "esquilineB" | "quirinal"> = { esquilineB: true },
  /** Spots kept open: the ground in front of a door or a city gate. */
  open: readonly P[] = []): Infill {
  if (!areas.length) return { buildings: [], covers: [], barriers: [] };
  const all = areas.flat(), xs = all.map((p) => p[0]), zs = all.map((p) => p[1]);
  const ground = new Ground(Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs));
  ground.keepOnly(areas);
  for (const b of standing) ground.take(b.rings[0]!);
  for (const c of covers) if (!c.ghost) ground.take(c.rings[0]!);
  for (const rings of water) ground.take(rings[0]!);
  for (const p of open) ground.takeLine([p, p], metres(OPEN_M));
  // The verge keeps the torches beside the roadway clear of every plot.
  for (const w of ways) ground.takeLine(w.points, metres((w.widthM ?? 7) / 2 + (w.kind === "footway" ? 0.3 : 1.6)));
  const roads = ways.filter((w) => w.kind !== "footway");
  const streetAt = (p: P): number => Math.min(...roads.map((w) => Math.min(...w.points.slice(1).map((b, i) => toSegment(p, w.points[i]!, b)))));
  // A plot lies along the nearest house wall.
  const lines = standing.filter((b) => b.rings[0]!.length <= 6).map((b) => {
    const [a, c] = [b.rings[0]![0]!, b.rings[0]![1]!];
    return { at: a, deg: (((Math.atan2(c[1] - a[1], c[0] - a[0]) * 180) / Math.PI) % 90 + 90) % 90 };
  });
  const bearings = new Map<string, number>();
  const bearingAt = ([x, z]: P): number => {
    const key = `${Math.round(x / 4)} ${Math.round(z / 4)}`;
    let deg = bearings.get(key);
    if (deg === undefined) bearings.set(key, (deg = lines.reduce((best, l) => (Math.hypot(l.at[0] - x, l.at[1] - z) < Math.hypot(best.at[0] - x, best.at[1] - z) ? l : best)).deg));
    return deg;
  };

  const out: Infill = { buildings: [], covers: [], barriers: [] };
  const cover = (kind: RawCover["kind"], cx: number, cz: number, w: number, d: number, deg: number): void => { out.covers.push({ kind, rings: [rectRing(cx, cz, w, d, deg)], ...district }); };
  const house = (rings: P[][], use: RawBuilding["use"], roof: RawBuilding["roof"], heightM: number): void => { out.buildings.push({ rings, use, roof, heightM: Math.round(heightM * 10) / 10, year: 320 }); };
  const lay = (cx: number, cz: number, w: number, d: number, deg: number): void => {
    const kind = chance(cx, cz, 1), size = chance(cx, cz, 2), street = streetAt([cx, cz]) * CITY_UNIT, a = (deg * Math.PI) / 180;
    const off = (u: number, v: number): P => [cx + metres(u * Math.cos(a) - v * Math.sin(a)), cz + metres(u * Math.sin(a) + v * Math.cos(a))];
    if (w >= 23 && street < 34 && kind < 0.45) {
      if (w >= 30) house(courtyardRings(cx, cz, w - 2, d - 1.5, 6.4, deg), "house", "hipped", 8.8 + size * 2.2);
      else house([rectRing(cx, cz, w - 1.5, d - 1, deg)], size < 0.3 ? "shop" : "house", size < 0.5 ? "gabled" : "hipped", 10 + size * 6);
      return;
    }
    if (w >= 16 && kind > 0.72) {
      // A workshop: a low hall along one side of its paved yard.
      cover("square", cx, cz, w, d, deg);
      house([rectRing(...off(0, -d * 0.24), w - 2.4, d * 0.4, deg)], "works", "gabled", 4.6 + size * 1.6);
      out.barriers.push(...plotWall(cx, cz, w, d, deg, streetAt));
      return;
    }
    if (w < 16 && kind > 0.6) { cover("square", cx, cz, w, d, deg); return; }
    cover("garden", cx, cz, w, d, deg);
    // Kitchen beds in rows; a path stays open round them and between them.
    const rows = Math.floor((d - 2) / 4.2);
    for (let i = 0; i < rows && kind < 0.55; i++) {
      const [x, z] = off(w * (size < 0.5 ? 0.12 : -0.12), (i - (rows - 1) / 2) * 4.2);
      cover("flowerbed", x, z, w * 0.62, 2.2, deg);
    }
    if (w >= 11) out.barriers.push(...plotWall(cx, cz, w, d, deg, streetAt));
  };

  for (const [w, d, clearM] of PLOTS) {
    const reach = metres(Math.min(w, d) / 2 + clearM) * 0.98;
    for (let pass = 0, laid = 1; laid && pass < 10; pass++) {
      laid = 0;
      ground.measure();
      // The spots that hug what stands come first, so the plots pack close.
      const spots: [number, P][] = [];
      ground.distance.forEach((far, cell) => { if (far >= reach && far < reach + 5) spots.push([far, ground.at(cell % ground.cols, Math.floor(cell / ground.cols))]); });
      spots.sort((a, b) => a[0] - b[0] || a[1][1] - b[1][1] || a[1][0] - b[1][0]);
      for (const [, [x, z]] of spots) {
        const along = bearingAt([x, z]);
        for (const deg of [along, along + 90]) {
          if (!ground.free(x, z, metres(w + clearM * 2), metres(d + clearM * 2), deg)) continue;
          ground.take(rectRing(x, z, w, d, deg));
          lay(x, z, w, d, deg);
          laid++;
          break;
        }
      }
    }
  }
  return out;
}
