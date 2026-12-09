// Steps walk points and chords that land inside a carriageway out to its kerb.
import type { SidewalkObstacles } from "./city-map-sidewalk-obstacles.ts";
import type { Point2 } from "./street-path-types.ts";

// How far `p` stands off the line from `a` to `b`.
function offLine(a: Point2, b: Point2, p: Point2): number {
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
  return len < 1e-9 ? Math.hypot(p[0] - a[0], p[1] - a[1]) : Math.abs((p[0] - a[0]) * dz - (p[1] - a[1]) * dx) / len;
}

/** One sample of a walk link, moved out to the kerb when it fell inside a carriageway. */
export interface KerbSample { readonly at: Point2; readonly lifted: boolean }

/**
 * Every sample along each link of a walk, `spacing` apart and strictly between its ends, each one that falls inside
 * a carriageway moved out past its kerb. Walking the walk's points with these samples between them is the full lift.
 */
export function kerbSamples(points: readonly Point2[], obstacles: SidewalkObstacles, spacing = 1): KerbSample[][] {
  const links: KerbSample[][] = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!, b = points[i]!;
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
    const steps = Math.max(1, Math.ceil(len / spacing));
    const link: KerbSample[] = [];
    for (let s = 1; s < steps; s++) {
      const raw: Point2 = [a[0] + dx * (s / steps), a[1] + dz * (s / steps)];
      let x = raw[0], z = raw[1];
      for (let hop = 0; hop < 5; hop++) {
        const hit = obstacles.roadHit(x, z, -1, -0.05);
        if (!hit) break;
        let vx = x - hit.foot[0], vz = z - hit.foot[1], vd = Math.hypot(vx, vz);
        if (vd < 1e-3) { vx = -dz / len; vz = dx / len; vd = 1; }
        x = hit.foot[0] + (vx / vd) * (hit.half + 0.36);
        z = hit.foot[1] + (vz / vd) * (hit.half + 0.36);
      }
      link.push({ at: [x, z], lifted: x !== raw[0] || z !== raw[1] });
    }
    links.push(link);
  }
  return links;
}

/**
 * Splits a walk so a chord that cuts through a carriageway steps out to the kerb. Of the full lift (`kerbSamples`)
 * only the moved points that turn a corner and the clear points either side of a moved stretch are kept, so a chord
 * that cuts nothing stays one link and a stretch along a kerb stays a few.
 */
export function liftOffCarriageway(points: readonly Point2[], obstacles: SidewalkObstacles, spacing = 1): Point2[] {
  if (points.length < 2) return points.map((p) => [p[0], p[1]]);
  const out: Point2[] = [[points[0]![0], points[0]![1]]];
  kerbSamples(points, obstacles, spacing).forEach((link, i) => {
    let lastClear: Point2 | undefined, lifting = false;
    for (const { at, lifted } of link) {
      if (lifted) {
        if (!lifting && lastClear) out.push(lastClear);
        // A lifted point in line with the two before it adds a node and no shape.
        if (lifting && out.length >= 2 && offLine(out[out.length - 2]!, at, out[out.length - 1]!) < 0.15) out.pop();
        out.push(at);
        lifting = true;
      } else {
        if (lifting) out.push(at);
        lifting = false;
        lastClear = at;
      }
    }
    const b = points[i + 1]!;
    out.push([b[0], b[1]]);
  });
  return out;
}

/** Moves a kerb point that landed in another carriageway back to the near kerb of that carriageway. */
export function clearOfOtherCarriageway(
  point: Point2, own: Point2, ownHalf: number, wayIndex: number, obstacles: SidewalkObstacles,
): Point2 {
  const hit = obstacles.roadHit(point[0], point[1], wayIndex, 0.05);
  if (!hit) return point;
  const dx = own[0] - hit.foot[0], dz = own[1] - hit.foot[1], d = Math.hypot(dx, dz) || 1;
  let placed: Point2 = [hit.foot[0] + (dx / d) * (hit.half + 0.28), hit.foot[1] + (dz / d) * (hit.half + 0.28)];
  const ownHit = obstacles.roadHit(placed[0], placed[1], -1, 0.02);
  if (ownHit && ownHit.dist < ownHalf - 0.02) {
    // The two carriageways overlap. Step out from our own centre until the point clears every lane.
    const ox = point[0] - own[0], oz = point[1] - own[1], od = Math.hypot(ox, oz) || 1;
    placed = point;
    for (let extra = 0.2; extra <= 3; extra += 0.2) {
      const nx = own[0] + (ox / od) * (ownHalf + extra);
      const nz = own[1] + (oz / od) * (ownHalf + extra);
      if (!obstacles.roadHit(nx, nz, -1, 0.02)) { placed = [nx, nz]; break; }
    }
  }
  return placed;
}
