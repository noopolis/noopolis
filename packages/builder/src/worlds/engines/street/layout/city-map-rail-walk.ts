// Moves a walking polyline off a tram or rail bed when it runs along the rails.
// A segment that crosses the rails (not parallel) stays, so people can cross.
import { ptKey, type SidewalkObstacles } from "./city-map-sidewalk-obstacles.ts";
import type { Point2 } from "./street-path-types.ts";

function clearOf(obstacles: SidewalkObstacles, x: number, z: number): boolean {
  const rail = obstacles.nearestRail(x, z);
  return !rail || rail.dist >= rail.half - 0.05;
}

// Steps away from the first rail's centerline, same side, until every parallel track is clear.
function stepOff(p: Point2, obstacles: SidewalkObstacles, gapFor: (half: number) => number): Point2 {
  const first = obstacles.nearestRail(p[0], p[1]);
  if (!first || clearOf(obstacles, p[0], p[1])) return p;
  const outward = (p[0] - first.foot[0]) * first.nx + (p[1] - first.foot[1]) * first.nz < 0 ? -1 : 1;
  let gap = gapFor(first.half);
  let at = p;
  for (let hop = 0; hop < 6; hop++) {
    at = [first.foot[0] + first.nx * outward * gap, first.foot[1] + first.nz * outward * gap];
    if (clearOf(obstacles, at[0], at[1])) return at;
    gap += 0.8;
  }
  return at;
}

// Keeps the ends where they are so crossings still meet. A stretch that runs along the rails
// steps sideways, walks beside the bed, then steps back.
export function pointBesideRail(p: Point2, obstacles: SidewalkObstacles): Point2 {
  return stepOff(p, obstacles, (half) => half + 1.6);
}

// How much of a segment lies on a bed whose track runs with it, sampled every half unit so a short link counts too,
// even where a crossing track is nearer.
function lengthAlongRail(a: Point2, b: Point2, obstacles: SidewalkObstacles): number {
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz), steps = Math.max(2, Math.ceil(len / 0.5));
  let on = 0;
  for (let s = 0; s <= steps; s++) {
    const rail = obstacles.alongRail(a[0] + dx * s / steps, a[1] + dz * s / steps, dx, dz);
    if (rail && rail.dist < rail.half - 0.05) on++;
  }
  return len * on / (steps + 1);
}

// A walk link runs along the rails when 2 units of it (about 5 m) lie on a bed that runs with it; a shorter brush
// stays, as a kerb sidewalk beside a street-running tram touches its bed without walking on it.
const ALONG_RAIL = 2;

// Moves a whole along-track stretch sideways until no part of it, not only its ends, lies on a bed that runs with
// it, so a walk over a bundle of tracks clears the neighbouring track too, without stepping onto a carriageway it
// was not already on. Falls back to stepping each end off.
function sideStep(a: Point2, b: Point2, obstacles: SidewalkObstacles, gap: (half: number) => number): [Point2, Point2] {
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1, nx = -dz / len, nz = dx / len;
  const mid: Point2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], rail = obstacles.alongRail(mid[0], mid[1], dx, dz);
  const onRoad = (p: Point2): boolean => obstacles.inOtherRoad(p[0], p[1], -1);
  const offRoad = !onRoad(a) && !onRoad(mid) && !onRoad(b);
  const lean = rail && (mid[0] - rail.foot[0]) * nx + (mid[1] - rail.foot[1]) * nz < 0 ? -1 : 1;
  for (let off = 0.8; off <= 6.4; off += 0.8) {
    for (const side of [lean, -lean]) {
      const pa: Point2 = [a[0] + nx * off * side, a[1] + nz * off * side], pb: Point2 = [b[0] + nx * off * side, b[1] + nz * off * side];
      if (clearOf(obstacles, pa[0], pa[1]) && clearOf(obstacles, pb[0], pb[1]) && lengthAlongRail(pa, pb, obstacles) === 0
        && !(offRoad && [pa, [(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2] as Point2, pb].some(onRoad))) return [pa, pb];
    }
  }
  return [stepOff(a, obstacles, gap), stepOff(b, obstacles, gap)];
}

export function shiftOffRails(points: Point2[], obstacles: SidewalkObstacles): void {
  if (points.length < 2) return;
  const gap = (half: number) => half + 1.6;
  const out: Point2[] = [[points[0]![0], points[0]![1]]];
  for (let i = 1; i < points.length; i++) {
    const a = out[out.length - 1]!, b = points[i]!;
    if (lengthAlongRail(a, b, obstacles) >= ALONG_RAIL) {
      const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
      const nudge = Math.min(0.35, len * 0.25), ux = dx / len, uz = dz / len;
      out.push(...sideStep([a[0] + ux * nudge, a[1] + uz * nudge], [b[0] - ux * nudge, b[1] - uz * nudge], obstacles, gap));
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
