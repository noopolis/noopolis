// Polygon-built bath halls for Pompeii: full-height walls along the excavated room outlines, doorways found where two
// outlines face each other, and vault haunches. Everything here is geometry in map units; heights and thicknesses
// are metres. Room outlines come from pompeii-bath-plod-spaces.ts (P-LOD space.ttl, CC BY 4.0).
import type { CitySolids, Material, Point2 } from "../../../shared/layout/index.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import type { SpaceRings } from "./pompeii-bath-plod-spaces.ts";
import type { WorkBridge } from "./pompeii-work-leisure-kit.ts";

export type Ring = readonly Point2[];

export function ringOf(spaces: SpaceRings, id: string): Ring {
  const flat = spaces[id];
  if (!flat) throw new Error(`Missing bath space ${id}`);
  const out: Point2[] = [];
  for (let i = 0; i + 1 < flat.length; i += 2) out.push([flat[i]!, flat[i + 1]!]);
  return out;
}

const signedArea = (r: Ring): number => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]!; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
export const ringAreaM2 = (r: Ring): number => Math.abs(signedArea(r)) * M * M;
export const ringCentroid = (r: Ring): Point2 => [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length];

export interface OrientedRect {
  readonly cx: number; readonly cz: number;
  /** Direction of the long axis, radians (the u axis of localAt). */
  readonly yaw: number;
  readonly longM: number; readonly shortM: number;
}

/** Smallest rectangle round the outline, found by turning a bounding box in 1.5 degree steps. */
export function orientedRect(ring: Ring): OrientedRect {
  let best: OrientedRect | undefined, bestArea = Infinity;
  for (let a = 0; a < 180; a += 1.5) {
    const yaw = (a * Math.PI) / 180, c = Math.cos(yaw), s = Math.sin(yaw);
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, z] of ring) {
      const u = x * c + z * s, v = -x * s + z * c;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const area = (u1 - u0) * (v1 - v0);
    if (area >= bestArea) continue;
    bestArea = area;
    const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2, lu = (u1 - u0) * M, lv = (v1 - v0) * M;
    const cx = cu * c - cv * s, cz = cu * s + cv * c;
    best = lu >= lv ? { cx, cz, yaw, longM: lu, shortM: lv } : { cx, cz, yaw: yaw + Math.PI / 2, longM: lv, shortM: lu };
  }
  return best!;
}

export interface Door { readonly at: Point2; readonly widthM: number }

const segDist = (p: Point2, a: Point2, b: Point2): { d: number; t: number } => {
  const dx = b[0] - a[0], dz = b[1] - a[1], len2 = dx * dx + dz * dz || 1e-9;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / len2));
  return { d: Math.hypot(p[0] - (a[0] + dx * t), p[1] - (a[1] + dz * t)), t };
};

/** Doorway centre where an edge of `a` faces a nearly parallel edge of `b` across a wall gap, or undefined. */
export function findDoor(a: Ring, b: Ring, widthM = 1.6): Door | undefined {
  let best: Door | undefined, bestOverlap = 0;
  for (let i = 0; i < a.length; i++) {
    const p = a[i]!, q = a[(i + 1) % a.length]!;
    const dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz);
    if (len * M < 1.2) continue;
    const ux = dx / len, uz = dz / len;
    for (let j = 0; j < b.length; j++) {
      const r = b[j]!, s = b[(j + 1) % b.length]!;
      const ex = s[0] - r[0], ez = s[1] - r[1], elen = Math.hypot(ex, ez);
      if (elen * M < 1.2 || Math.abs((ex * uz - ez * ux) / elen) > 0.26) continue;
      const gap = Math.abs((r[0] - p[0]) * uz - (r[1] - p[1]) * ux);
      if (gap > 1.3) continue;
      const t0 = (r[0] - p[0]) * ux + (r[1] - p[1]) * uz, t1 = (s[0] - p[0]) * ux + (s[1] - p[1]) * uz;
      const lo = Math.max(0, Math.min(t0, t1)), hi = Math.min(len, Math.max(t0, t1));
      if (hi - lo <= bestOverlap) continue;
      bestOverlap = hi - lo;
      best = { at: [p[0] + ux * (lo + hi) / 2, p[1] + uz * (lo + hi) / 2], widthM };
    }
  }
  return bestOverlap * M >= 1.4 ? best : undefined;
}

export interface WallStyle {
  readonly heightM: number;
  readonly thickM: number;
  readonly upper: Material;
  readonly dado: Material;
  readonly dadoM: number;
}

/** Remembers drawn wall lines so two rooms sharing a wall draw it once. */
export class WallBook {
  private readonly lines: [Point2, Point2][] = [];
  covers(a: Point2, b: Point2): boolean {
    return [0.1, 0.5, 0.9].every((t) => {
      const p: Point2 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      return this.lines.some(([c, d]) => segDist(p, c, d).d < 0.34);
    });
  }
  add(a: Point2, b: Point2): void { this.lines.push([a, b]); }
}

/** Walls round one room, leaving doorway gaps with lintels. Returns how many wall boxes it drew. */
export function drawHallWalls(
  br: WorkBridge, m: CitySolids, ring: Ring, style: WallStyle, doors: readonly Door[], book: WallBook,
): number {
  const ccw = signedArea(ring) > 0;
  let drawn = 0;
  const piece = (a: Point2, b: Point2, y0: number, h: number, mat: Material): void => {
    if (h > 0.05 && Math.hypot(b[0] - a[0], b[1] - a[1]) * M > 0.12) { br.wallRun(m, a, b, h, style.thickM, mat, y0); drawn++; }
  };
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]!, q = ring[(i + 1) % ring.length]!;
    const dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz);
    if (len * M < 0.45) continue;
    // Shift the wall line out of the room by half a wall so the clear floor keeps the surveyed outline.
    const k = (ccw ? 1 : -1) * (style.thickM / 2 / M) / len;
    const a: Point2 = [p[0] + dz * k, p[1] - dx * k], b: Point2 = [q[0] + dz * k, q[1] - dx * k];
    if (book.covers(a, b)) continue;
    book.add(a, b);
    const gaps = doors
      .map((door) => ({ door, ...segDist(door.at, p, q) }))
      .filter((g) => g.d < 0.9)
      .map((g) => ({ t0: Math.max(0, g.t - g.door.widthM / 2 / M / len), t1: Math.min(1, g.t + g.door.widthM / 2 / M / len) }))
      .sort((x, y) => x.t0 - y.t0);
    const at = (t: number): Point2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    let from = 0;
    const solid = (t0: number, t1: number): void => {
      piece(at(t0), at(t1), 0, style.dadoM, style.dado);
      piece(at(t0), at(t1), style.dadoM, style.heightM - style.dadoM, style.upper);
    };
    for (const g of gaps) {
      solid(from, g.t0);
      piece(at(g.t0), at(g.t1), 2.45, style.heightM - 2.45, style.upper);
      from = g.t1;
    }
    solid(from, 1);
  }
  return drawn;
}

/** Stepped haunches of a barrel vault along both long sides of the hall (crown cut away so the room stays open). */
export function drawVaultHaunches(br: WorkBridge, m: CitySolids, r: OrientedRect, baseM: number, mat: Material): void {
  const c = Math.cos(r.yaw), s = Math.sin(r.yaw);
  const steps: readonly (readonly [number, number])[] = [[0.0, 0.0], [0.32, 0.5], [0.72, 0.95], [1.2, 1.3]];
  for (const side of [-1, 1] as const) {
    for (const [off, rise] of steps) {
      const v = side * (r.shortM / 2 - 0.3 - off), half = r.longM / 2 - 0.6;
      const a: Point2 = [r.cx + (-half * c - v * s) / M, r.cz + (-half * s + v * c) / M];
      const b: Point2 = [r.cx + (half * c - v * s) / M, r.cz + (half * s + v * c) / M];
      br.wallRun(m, a, b, 0.42, 0.42, mat, baseM + rise);
    }
  }
}

/** Offset of a point by metres along the long (u) and short (v) axes of a rectangle. */
export function rectPoint(r: OrientedRect, uM: number, vM: number): Point2 {
  const c = Math.cos(r.yaw), s = Math.sin(r.yaw);
  return [r.cx + (uM * c - vM * s) / M, r.cz + (uM * s + vM * c) / M];
}

/** The parts of a long wall (metres along u, `half` each way) that fittings may stand against: not before a doorway in it,
 *  nor beside `keep`, a stretch of the room that something else takes up. */
export function wallRuns(
  r: OrientedRect, side: number, half: number, doors: readonly Door[] = [], keep?: readonly [number, number],
): readonly (readonly [number, number])[] {
  const c = Math.cos(r.yaw), s = Math.sin(r.yaw), gaps: (readonly [number, number])[] = keep ? [keep] : [];
  for (const door of doors) {
    const dx = (door.at[0] - r.cx) * M, dz = (door.at[1] - r.cz) * M, u = dx * c + dz * s, v = -dx * s + dz * c;
    if (Math.abs(v - (side * r.shortM) / 2) < 1.35 && Math.abs(u) < r.longM / 2) gaps.push([u - door.widthM / 2 - 0.15, u + door.widthM / 2 + 0.15]);
  }
  const out: [number, number][] = [];
  let from = -half;
  for (const [a, b] of gaps.sort((p, q) => p[0] - q[0])) { if (a - from > 0.5) out.push([from, Math.min(a, half)]); from = Math.max(from, b); }
  if (half - from > 0.5) out.push([from, half]);
  return out;
}
