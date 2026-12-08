// Moves a walking polyline off a tram or rail bed when it runs along the rails.
// A segment that crosses the rails (not parallel) stays, so people can cross.
import { dist2, ptKey, type SidewalkObstacles } from "./city-map-sidewalk-obstacles.ts";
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

export function shiftOffRails(points: Point2[], obstacles: SidewalkObstacles): void {
  if (points.length < 2) return;
  const gap = (half: number) => half + 1.6;
  const out: Point2[] = [[points[0]![0], points[0]![1]]];
  for (let i = 1; i < points.length; i++) {
    const a = out[out.length - 1]!, b = points[i]!;
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
    let parallel = false;
    const steps = Math.max(1, Math.ceil(len / 4));
    for (let s = 1; s < steps; s++) {
      const f = s / steps;
      const rail = obstacles.nearestRail(a[0] + dx * f, a[1] + dz * f);
      if (!rail || rail.dist >= rail.half - 0.05) continue;
      if (Math.abs((dx * rail.dx + dz * rail.dz) / len) < 0.72) continue;
      parallel = true;
      break;
    }
    if (parallel) {
      const nudge = Math.min(0.35, len * 0.25);
      const ux = dx / len, uz = dz / len;
      out.push(stepOff([a[0] + ux * nudge, a[1] + uz * nudge], obstacles, gap));
      out.push(stepOff([b[0] - ux * nudge, b[1] - uz * nudge], obstacles, gap));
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

function besideCarriageway(x: number, z: number, obstacles: SidewalkObstacles): Point2 {
  for (let hop = 0; hop < 5; hop++) {
    const hit = obstacles.roadHit(x, z, -1, -0.05);
    if (!hit) break;
    const vx = x - hit.foot[0], vz = z - hit.foot[1], vd = Math.hypot(vx, vz);
    if (vd < 0.05) break;
    x = hit.foot[0] + (vx / vd) * (hit.half + 0.36);
    z = hit.foot[1] + (vz / vd) * (hit.half + 0.36);
  }
  return [x, z];
}

/** Moves each walk vertex out of a surface lane. One key moves once, so doors and crossings stay joined. A crossing that would shrink under 0.24 keeps its ends. */
export function liftNetworkOffCarriageway(
  corridors: { surface: string; points: Point2[] }[],
  crossings: [Point2, Point2][],
  obstacles: SidewalkObstacles,
): Map<string, Point2> {
  const moved = new Map<string, Point2>();
  const propose = (p: Point2): void => {
    const next = besideCarriageway(p[0], p[1], obstacles);
    if (next[0] !== p[0] || next[1] !== p[1]) moved.set(ptKey(p), next);
  };
  for (const corridor of corridors) {
    if (corridor.surface === "crossing") continue;
    for (const p of corridor.points) propose(p);
  }
  for (const [a, b] of crossings) {
    if (dist2(moved.get(ptKey(a)) ?? a, moved.get(ptKey(b)) ?? b) >= 0.24) continue;
    moved.delete(ptKey(a));
    moved.delete(ptKey(b));
  }
  const at = (p: Point2): Point2 => moved.get(ptKey(p)) ?? [p[0], p[1]];
  for (const corridor of corridors) {
    if (corridor.surface === "crossing" || corridor.points.length < 2) continue;
    const shifted = corridor.points.map(at);
    const out: Point2[] = [];
    for (let i = 1; i < shifted.length; i++) {
      const a = shifted[i - 1]!, b = shifted[i]!;
      const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
      const steps = Math.max(1, Math.ceil(len));
      let cuts = false;
      for (let s = 1; s < steps; s++) {
        if (obstacles.roadHit(a[0] + dx * (s / steps), a[1] + dz * (s / steps), -1, -0.05)) { cuts = true; break; }
      }
      if (i === 1) out.push(a);
      if (!cuts) { out.push(b); continue; }
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        out.push(s === steps ? b : besideCarriageway(a[0] + dx * t, a[1] + dz * t, obstacles));
      }
    }
    corridor.points = out;
  }
  for (const link of crossings) {
    link[0] = at(link[0]!);
    link[1] = at(link[1]!);
  }
  return moved;
}
