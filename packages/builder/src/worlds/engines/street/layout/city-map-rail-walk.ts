// Moves a walking polyline off a tram or rail bed when it runs along the rails.
// A segment that crosses the rails (not parallel) stays, so people can cross.
import { ptKey, type SidewalkObstacles } from "./city-map-sidewalk-obstacles.ts";
import type { Point2 } from "./street-path-types.ts";

function stepOff(p: Point2, obstacles: SidewalkObstacles, gapFor: (half: number) => number): Point2 {
  const rail = obstacles.nearestRail(p[0], p[1]);
  if (!rail) return p;
  const sign = (p[0] - rail.foot[0]) * rail.nx + (p[1] - rail.foot[1]) * rail.nz < 0 ? -1 : 1;
  return [rail.foot[0] + rail.nx * sign * gapFor(rail.half), rail.foot[1] + rail.nz * sign * gapFor(rail.half)];
}

// Keeps the ends where they are so crossings still meet. A stretch that runs along the rails
// steps sideways, walks beside the bed, then steps back.
export function shiftOffRails(points: Point2[], obstacles: SidewalkObstacles): void {
  if (points.length < 2) return;
  const out: Point2[] = [[points[0]![0], points[0]![1]]];
  for (let i = 1; i < points.length; i++) {
    const a = out[out.length - 1]!, b = points[i]!;
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
    const mid: Point2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const rail = obstacles.nearestRail(mid[0], mid[1]);
    const parallel = !!rail && Math.abs((dx * rail.dx + dz * rail.dz) / len) >= 0.72 && rail.dist < rail.half - 0.05;
    if (parallel) {
      const nudge = Math.min(0.35, len * 0.25);
      const ux = dx / len, uz = dz / len;
      out.push(stepOff([a[0] + ux * nudge, a[1] + uz * nudge], obstacles, (half) => half + 0.45));
      out.push(stepOff([b[0] - ux * nudge, b[1] - uz * nudge], obstacles, (half) => half + 0.45));
    }
    out.push([b[0], b[1]]);
  }
  points.splice(0, points.length, ...out);
}

// Shifts finished corridors, then moves crossing ends that still name the old point.
// Shared point objects are already updated; copies are rewritten from the old key.
export function shiftNetworkOffRails(
  corridors: { points: Point2[] }[],
  crossings: [Point2, Point2][],
  obstacles: SidewalkObstacles,
): Map<string, Point2> {
  const moved = new Map<string, Point2>();
  for (const corridor of corridors) {
    const before = corridor.points.map((p): Point2 => [p[0], p[1]]);
    shiftOffRails(corridor.points, obstacles);
    if (corridor.points.length === before.length) {
      for (let i = 0; i < before.length; i++) {
        const from = before[i]!, to = corridor.points[i]!;
        if (from[0] === to[0] && from[1] === to[1]) continue;
        moved.set(ptKey(from), [to[0], to[1]]);
      }
    }
  }
  for (const link of crossings) {
    for (let end = 0; end < 2; end++) {
      const next = moved.get(ptKey(link[end]!));
      if (next) link[end] = [next[0], next[1]];
    }
  }
  return moved;
}
