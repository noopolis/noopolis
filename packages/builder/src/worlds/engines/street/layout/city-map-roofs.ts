// A ridged roof on a map footprint, the way the backdrop draws one: two slopes from the eave up to a ridge along the
// footprint's long side, cut to the footprint itself, and the walls rising to it where the roof line passes over
// them. Nothing of it reaches past the footprint, so a place's roof never stands over its neighbour.
import type { CitySolids, Material } from "../../../shared/layout/city-solids.ts";
import { earClip, keyhole, orientedBox } from "../../../shared/layout/footprint-geometry.ts";
import { keepLeft } from "../../../shared/layout/footprint-overlap.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

/** The ridge over a footprint: along u, at `mid` across it (along v), `half` from the ridge to the eave. */
export interface Ridge { u: Point2; v: Point2; mid: number; half: number; eave: number; rise: number }

export function ridgeOver(ring: readonly Point2[], eave: number, rise: number): Ridge {
  const { u, v, lo, hi } = orientedBox(ring);
  return { u, v, mid: (lo[1] + hi[1]) / 2, half: Math.max(1e-6, (hi[1] - lo[1]) / 2), eave, rise };
}

/** The roof line over a point: the eave at the footprint's long sides, the ridge's height along its middle. */
export const roofLine = (ridge: Ridge, [x, z]: Point2): number =>
  ridge.eave + ridge.rise * Math.max(0, 1 - Math.abs(x * ridge.v[0] + z * ridge.v[1] - ridge.mid) / ridge.half);

// The ridge line's two ends far apart, either way along it.
function ridgeLine(ridge: Ridge, way: 1 | -1): [Point2, Point2] {
  const at: Point2 = [ridge.v[0] * ridge.mid, ridge.v[1] * ridge.mid];
  return [[at[0] - way * ridge.u[0], at[1] - way * ridge.u[1]], [at[0] + way * ridge.u[0], at[1] + way * ridge.u[1]]];
}

// An edge, split where it crosses the ridge so a wall's top follows the roof line.
function splitAtRidge(ridge: Ridge, a: Point2, b: Point2): Point2[] {
  const side = (p: Point2): number => p[0] * ridge.v[0] + p[1] * ridge.v[1] - ridge.mid, sa = side(a), sb = side(b);
  if (sa * sb >= 0) return [a, b];
  const t = sa / (sa - sb);
  return [a, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], b];
}

/** The walls from the eave up to the roof line, the slopes over the footprint and the stone along the ridge. */
export function drawRidgeRoof(m: CitySolids, rings: readonly (readonly Point2[])[], ridge: Ridge, wall: Material, roof: Material,
  ridgeStone?: Material): void {
  const lift = (p: Point2): Point3 => [p[0], roofLine(ridge, p), p[1]];
  for (const ring of rings) ring.forEach((a, i) => {
    const points = splitAtRidge(ridge, a, ring[(i + 1) % ring.length]!);
    for (let j = 0; j + 1 < points.length; j++) {
      const p = points[j]!, q = points[j + 1]!, hp = roofLine(ridge, p), hq = roofLine(ridge, q);
      if (hp - ridge.eave < 1e-4 && hq - ridge.eave < 1e-4) continue;
      m.face([[p[0], ridge.eave, p[1]], [q[0], ridge.eave, q[1]], [q[0], hq, q[1]], [p[0], hp, p[1]]], wall);
    }
  });
  for (const triangle of earClip(keyhole(rings)))
    for (const way of [1, -1] as const) {
      const slope = keepLeft(triangle, ...ridgeLine(ridge, way));
      for (let i = 1; i + 1 < slope.length; i++) m.face([lift(slope[0]!), lift(slope[i]!), lift(slope[i + 1]!)], roof);
    }
  if (!ridgeStone) return;
  // The ridge cap, from where the ridge enters the footprint to where it leaves it.
  const [from] = ridgeLine(ridge, 1), outer = rings[0] ?? [];
  let lo = Infinity, hi = -Infinity;
  outer.forEach((a, i) => {
    const crossing = splitAtRidge(ridge, a, outer[(i + 1) % outer.length]!);
    if (crossing.length < 3) return;
    const along = (crossing[1]![0] - from[0]) * ridge.u[0] + (crossing[1]![1] - from[1]) * ridge.u[1];
    [lo, hi] = [Math.min(lo, along), Math.max(hi, along)];
  });
  if (!(hi > lo)) return;
  const top = ridge.eave + ridge.rise, at = (s: number, y: number): Point3 => [from[0] + ridge.u[0] * s, y, from[1] + ridge.u[1] * s];
  m.face([at(lo, top + .06), at(hi, top + .06), at(hi, top - .02), at(lo, top - .02)], ridgeStone);
}
