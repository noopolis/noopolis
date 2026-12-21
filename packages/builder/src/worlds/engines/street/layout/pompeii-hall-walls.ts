// Real long walls of the Pompeii Forum halls (Basilica, Building of Eumachia, Macellum), read from the footprint ring.
// A wall is a straight run on one frame side that stays inside the footprint and starts and ends on its edge, so the
// painted wall, the exterior shell and the interior all stand on the same plane and no painting floats in the open.
import type { Point2 } from "../../../shared/layout/index.ts";
import type { LandmarkFrame } from "./city-landmark-kit.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";

/** Depth (frame units) of the masonry behind each hall's long walls; the footprint must hold it, so it never overhangs. */
export const HALL_WALL_DEPTH = { basilica: 0.4, eumachia: 1.2, macellum: 1.2 } as const;

/** A straight wall on frame side `side`: plane `v` (frame units), running from `u0` to `u1`. */
export interface HallWall { readonly side: -1 | 1; readonly v: number; readonly u0: number; readonly u1: number }

const STEP_M = 0.05; // sampling step along the wall
const END_M = 0.07; // a wall end must lie this close to the footprint edge
const GAP_CAP_M = 2.5; // behind-the-edge distance counted at most this much, so a deep alcove does not decide the wall
const GAP_M = 40; // length (m) traded for each metre the wall stands behind the footprint edge on average

type UV = readonly [number, number];

const toFrame = (f: LandmarkFrame, ring: readonly Point2[]): UV[] =>
  ring.map((p) => [(p[0] - f.cx) * f.u[0] + (p[1] - f.cz) * f.u[1], (p[0] - f.cx) * f.v[0] + (p[1] - f.cz) * f.v[1]]);

/** Footprint crossings of the frame line at `u`, ascending in v. */
function crossings(pts: readonly UV[], u: number): number[] {
  const hits: number[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!, b = pts[(i + 1) % pts.length]!;
    if ((a[0] - u) * (b[0] - u) > 0 || a[0] === b[0]) continue;
    hits.push(a[1] + ((u - a[0]) / (b[0] - a[0])) * (b[1] - a[1]));
  }
  return hits.sort((p, q) => p - q);
}

const insideAt = (pts: readonly UV[], u: number, v: number): boolean => {
  const h = crossings(pts, u);
  for (let i = 0; i + 1 < h.length; i += 2) if (v >= h[i]! && v <= h[i + 1]!) return true;
  return false;
};

function distToRing(pts: readonly UV[], u: number, v: number): number {
  let best = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!, b = pts[(i + 1) % pts.length]!, dx = b[0] - a[0], dv = b[1] - a[1], l2 = dx * dx + dv * dv || 1;
    const t = Math.max(0, Math.min(1, ((u - a[0]) * dx + (v - a[1]) * dv) / l2));
    best = Math.min(best, Math.hypot(u - a[0] - dx * t, v - a[1] - dv * t));
  }
  return best * M;
}

/** The long wall of `ring` on frame `side`: the run with the best length against its average gap behind the edge. */
export function hallWall(f: LandmarkFrame, ring: readonly Point2[], side: -1 | 1, depth: number): HallWall {
  const pts = toFrame(f, ring), step = STEP_M / M, n = Math.floor((2 * f.halfU) / step);
  const edge: number[] = [];
  for (let k = 0; k <= n; k++) {
    const h = crossings(pts, -f.halfU + k * step);
    edge.push(h.length >= 2 ? (side > 0 ? h[h.length - 1]! : h[0]!) : NaN);
  }
  const GAP_CAP = GAP_CAP_M / M, grid = 0.05 / M, cands = new Set<number>();
  for (const e of edge) if (!Number.isNaN(e)) cands.add((side > 0 ? Math.floor(e / grid) : Math.ceil(e / grid)) * grid);
  // The masonry behind the wall must stand inside the footprint too.
  const solid = (u: number, v: number): boolean => [0.25, 0.5, 0.75, 1].every((t) => insideAt(pts, u, v - side * depth * t));
  // Slides a run end out to where the wall plane meets the footprint's side edge.
  const snap = (u: number, dir: -1 | 1, v: number): number => {
    const fine = 0.005 / M;
    for (let i = 0; i < 120 && insideAt(pts, u + dir * fine, v) && solid(u + dir * fine, v); i++) u += dir * fine;
    return u;
  };
  const inset = 0.035 / M; // keeps the painted ends just inside the footprint
  let best: HallWall | undefined, bestScore = -Infinity;
  for (const c of cands) {
    const inside = (k: number): boolean => !Number.isNaN(edge[k]!) && side * (edge[k]! - c) >= 0 && solid(-f.halfU + k * step, c);
    for (let k = 0; k <= n; k++) {
      if (!inside(k)) continue;
      const start = k;
      let gap = 0;
      while (k <= n && inside(k)) { gap += Math.min(side * (edge[k]! - c), GAP_CAP); k++; }
      const end = k - 1, count = end - start + 1;
      const u0 = snap(-f.halfU + start * step, -1, c), u1 = snap(-f.halfU + end * step, 1, c);
      if (distToRing(pts, u0, c) > END_M || distToRing(pts, u1, c) > END_M) continue;
      const score = (end - start) * STEP_M - GAP_M * ((gap / count) * M);
      if (score > bestScore) { bestScore = score; best = { side, v: c, u0: u0 + inset, u1: u1 - inset }; }
    }
  }
  return best ?? { side, v: side * f.halfV, u0: -f.halfU, u1: f.halfU };
}

/** Longest u run (frame units) where the whole band [vLo, vHi] stands inside the footprint. */
export function hallBandU(f: LandmarkFrame, ring: readonly Point2[], vLo: number, vHi: number): readonly [number, number] {
  const pts = toFrame(f, ring), step = STEP_M * 4 / M, n = Math.floor((2 * f.halfU) / step), rows = 12;
  const ok = (u: number): boolean => Array.from({ length: rows + 1 }, (_, i) => vLo + ((vHi - vLo) * i) / rows).every((v) => insideAt(pts, u, v));
  let best: [number, number] = [0, 0];
  for (let k = 0; k <= n; k++) {
    const u0 = -f.halfU + k * step;
    if (!ok(u0)) continue;
    let u1 = u0;
    while (k + 1 <= n && ok(-f.halfU + (k + 1) * step)) { k++; u1 = -f.halfU + k * step; }
    if (u1 - u0 > best[1] - best[0]) best = [u0, u1];
  }
  return best[1] > best[0] ? best : [-f.halfU, f.halfU];
}

/** Both long walls of a hall plus the band between them that is solid footprint end to end. */
export interface HallShell { readonly lo: HallWall; readonly hi: HallWall; readonly u0: number; readonly u1: number; readonly cu: number; readonly cv: number; readonly len: number; readonly wid: number }

export function hallShell(f: LandmarkFrame, ring: readonly Point2[], depth: number): HallShell {
  const lo = hallWall(f, ring, -1, depth), hi = hallWall(f, ring, 1, depth), [u0, u1] = hallBandU(f, ring, lo.v, hi.v);
  return { lo, hi, u0, u1, cu: (u0 + u1) / 2, cv: (lo.v + hi.v) / 2, len: u1 - u0, wid: hi.v - lo.v };
}
