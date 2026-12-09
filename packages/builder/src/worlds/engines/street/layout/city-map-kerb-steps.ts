// Steps walk points and chords that land inside a carriageway out to its kerb.
import type { SidewalkObstacles } from "./city-map-sidewalk-obstacles.ts";
import type { Point2 } from "./street-path-types.ts";

/** Splits a walk so a chord that cuts through a carriageway steps out to the kerb. */
export function liftOffCarriageway(points: readonly Point2[], obstacles: SidewalkObstacles): Point2[] {
  if (points.length < 2) return points.map((p) => [p[0], p[1]]);
  const out: Point2[] = [[points[0]![0], points[0]![1]]];
  for (let i = 1; i < points.length; i++) {
    const a = out[out.length - 1]!, b = points[i]!;
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
    const steps = Math.max(1, Math.ceil(len));
    for (let s = 1; s <= steps; s++) {
      let x = a[0] + dx * (s / steps), z = a[1] + dz * (s / steps);
      if (s !== steps) {
        for (let hop = 0; hop < 5; hop++) {
          const hit = obstacles.roadHit(x, z, -1, -0.05);
          if (!hit) break;
          let vx = x - hit.foot[0], vz = z - hit.foot[1], vd = Math.hypot(vx, vz);
          if (vd < 1e-3) { vx = -dz / len; vz = dx / len; vd = 1; }
          x = hit.foot[0] + (vx / vd) * (hit.half + 0.36);
          z = hit.foot[1] + (vz / vd) * (hit.half + 0.36);
        }
      }
      out.push([x, z]);
    }
  }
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
