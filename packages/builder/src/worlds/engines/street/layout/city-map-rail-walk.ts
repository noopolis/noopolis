// Moves a walking polyline off a tram or rail bed when it runs along the rails.
// A segment that crosses the rails (not parallel) stays, so people can cross.
import type { SidewalkObstacles } from "./city-map-sidewalk-obstacles.ts";
import type { Point2 } from "./street-path-types.ts";

export function shiftOffRails(points: Point2[], obstacles: SidewalkObstacles): void {
  if (points.length < 2) return;
  for (let i = 0; i < points.length; i++) {
    const p = points[i]!;
    const rail = obstacles.nearestRail(p[0], p[1]);
    if (!rail || rail.dist >= rail.half - 0.05) continue;
    const prev = points[Math.max(0, i - 1)]!, next = points[Math.min(points.length - 1, i + 1)]!;
    const tx = next[0] - prev[0], tz = next[1] - prev[1], tl = Math.hypot(tx, tz) || 1;
    if (Math.abs((tx * rail.dx + tz * rail.dz) / tl) < 0.72) continue;
    const side = (p[0] - rail.foot[0]) * rail.nx + (p[1] - rail.foot[1]) * rail.nz;
    const sign = side < 0 ? -1 : 1;
    const gap = rail.half + 0.45;
    points[i] = [rail.foot[0] + rail.nx * sign * gap, rail.foot[1] + rail.nz * sign * gap];
  }
}
