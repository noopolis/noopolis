// Walls, posts, stairs and floors with holes for the opened Colosseum, all in metres: `u` runs east along the long axis,
// `v` south along the short one, heights count from the floor of the ground arcade.
import type { CitySolids, Material } from "../../../shared/layout/index.ts";
import { facing } from "./city-landmark-kit.ts";
import type { ColosseumSite } from "./colosseum-plan.ts";

export type Spot = readonly [number, number];

export interface Masonry {
  /** A wall of a thickness from one place to another, and between two heights; `cut` paints its top, where the view cuts it. */
  wall(from: Spot, to: Spot, thick: number, low: number, high: number | readonly [number, number], paint: Material, cut?: Material): void;
  /** A square post, turned so that its side faces along `along`. */
  post(at: Spot, along: Spot, wide: number, deep: number, low: number, high: number, paint: Material, cut?: Material): void;
  /** Steps `wide` metres wide that climb from one place to another, on a slope of masonry. */
  flight(from: Spot, to: Spot, wide: number, low: number, high: number, tread: Material, riser: Material): void;
  flat(points: readonly Spot[], height: number, paint: Material, light?: number): void;
  /** A plate that leans: one height for each corner. */
  plate(points: readonly Spot[], heights: readonly number[], paint: Material, light?: number): void;
}

export function masonry(m: CitySolids, site: ColosseumSite): Masonry {
  const side = (a: Spot, b: Spot, low0: number, low1: number, high0: number, high1: number, paint: Material, out: Spot, dim = 1): void => {
    const p = site.put(0, 0, 0), q = site.put(out[0], out[1], 0), l = Math.hypot(q[0] - p[0], q[2] - p[2]) || 1;
    // Little light reaches the foot of a wall between other walls.
    m.face([site.put(...a, low0), site.put(...b, low1), site.put(...b, high1), site.put(...a, high0)], paint, facing([(q[0] - p[0]) / l, (q[2] - p[2]) / l]) * dim, [.72, .72, 1, 1]);
  };
  const block = (corners: readonly [Spot, Spot, Spot, Spot], low: number, highs: readonly [number, number, number, number], paint: Material, cut: Material): void => {
    const mid: Spot = [(corners[0][0] + corners[2][0]) / 2, (corners[0][1] + corners[2][1]) / 2];
    corners.forEach((a, i) => {
      const j = (i + 1) % 4, b = corners[j]!;
      side(a, b, low, low, highs[i]!, highs[j]!, paint, [(a[0] + b[0]) / 2 - mid[0], (a[1] + b[1]) / 2 - mid[1]]);
    });
    m.face(corners.map((c, i) => site.put(...c, highs[i]!)), cut, 1);
  };
  const beside = (from: Spot, to: Spot, half: number): readonly [Spot, Spot, Spot, Spot] => {
    const du = to[0] - from[0], dv = to[1] - from[1], l = Math.hypot(du, dv) || 1, nu = -dv / l * half, nv = du / l * half;
    return [[from[0] + nu, from[1] + nv], [to[0] + nu, to[1] + nv], [to[0] - nu, to[1] - nv], [from[0] - nu, from[1] - nv]];
  };
  return {
    wall(from, to, thick, low, high, paint, cut = paint) {
      const [h0, h1] = typeof high === "number" ? [high, high] : high;
      block(beside(from, to, thick / 2), low, [h0, h1, h1, h0], paint, cut);
    },
    post(at, along, wide, deep, low, high, paint, cut = paint) {
      const l = Math.hypot(...along) || 1, u = along[0] / l * deep / 2, v = along[1] / l * deep / 2;
      block(beside([at[0] - u, at[1] - v], [at[0] + u, at[1] + v], wide / 2), low, [high, high, high, high], paint, cut);
    },
    flight(from, to, wide, low, high, tread, riser) {
      const steps = Math.max(2, Math.round((high - low) / .3)), at = (t: number): Spot => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
      const [, , rightEnd, rightStart] = beside(from, to, wide / 2), [leftStart, leftEnd] = beside(from, to, wide / 2), back: Spot = [from[0] - to[0], from[1] - to[1]];
      const edge = (a: Spot, b: Spot, t: number): Spot => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      for (let i = 0; i < steps; i++) {
        const t0 = i / steps, t1 = (i + 1) / steps, h0 = low + (high - low) * t0, h1 = low + (high - low) * t1;
        const l0 = edge(leftStart, leftEnd, t0), r0 = edge(rightStart, rightEnd, t0), l1 = edge(leftStart, leftEnd, t1), r1 = edge(rightStart, rightEnd, t1);
        side(l0, r0, h0, h0, h1, h1, riser, back);
        m.face([site.put(...l0, h1), site.put(...r0, h1), site.put(...r1, h1), site.put(...l1, h1)], tread, 1, [1.02, 1.02, .86, .86]);
      }
      // The masonry under the steps, seen from beside and from behind.
      const mid = at(.5);
      side(leftEnd, rightEnd, low, low, high, high, riser, [-back[0], -back[1]]);
      for (const [a, b] of [[leftStart, leftEnd], [rightStart, rightEnd]] as const) side(a, b, low, low, low + (high - low) / steps, high, riser, [(a[0] + b[0]) / 2 - mid[0], (a[1] + b[1]) / 2 - mid[1]], .9);
    },
    flat(points, height, paint, light = 1) { m.face(points.map((p) => site.put(...p, height)), paint, light); },
    plate(points, heights, paint, light = .95) { m.face(points.map((p, i) => site.put(...p, heights[i]!)), paint, light); },
  };
}

/** The part of a convex outline on one side of a line: where `keep` is positive, right of `a` to `b` in these axes. */
function half(points: readonly Spot[], a: Spot, b: Spot, keep: 1 | -1): Spot[] {
  const side = (p: Spot): number => ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) * keep, out: Spot[] = [];
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length]!, sp = side(p), sq = side(q);
    if (sp >= 0) out.push(p);
    if (sp > 0 && sq < 0 || sp < 0 && sq > 0) { const t = sp / (sp - sq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
  });
  return out.length > 2 ? out : [];
}

/** A convex outline without convex holes, as convex pieces. The holes run round like the axes: east, then south. */
export function without(outline: readonly Spot[], holes: readonly (readonly Spot[])[]): (readonly Spot[])[] {
  let pieces: (readonly Spot[])[] = [outline];
  for (const hole of holes) pieces = pieces.flatMap((piece) => {
    const kept: (readonly Spot[])[] = [];
    let rest: readonly Spot[] = piece;
    for (let i = 0; i < hole.length && rest.length; i++) {
      const a = hole[i]!, b = hole[(i + 1) % hole.length]!, outside = half(rest, a, b, -1);
      rest = half(rest, a, b, 1);
      if (outside.length) kept.push(outside);
    }
    return rest.length ? kept : [piece];
  });
  return pieces;
}

/** Does a place lie in a convex outline? */
export const inside = (p: Spot, outline: readonly Spot[]): boolean => outline.every((a, i) => {
  const b = outline[(i + 1) % outline.length]!;
  return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) >= 0;
});
