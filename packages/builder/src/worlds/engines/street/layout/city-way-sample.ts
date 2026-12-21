// Headings and points along a mapped way, for spots set along its kerb.
import type { MapWay } from "./city-map-data.ts";
import type { Point2 } from "./street-path-types.ts";

export function segHeading(ways: readonly MapWay[], way: number, segment: number): number {
  const pts = ways[way]!.points;
  const a = pts[segment]!, b = pts[segment + 1] ?? a;
  return Math.atan2(b[1] - a[1], b[0] - a[0]);
}

export function sampleWayAt(pts: readonly Point2[], seg: number, t: number, delta: number): { at: Point2; heading: number } | null {
  let s = seg;
  const p0 = pts[s]!, p1 = pts[s + 1];
  if (!p1) return null;
  let cx = p0[0] + (p1[0] - p0[0]) * t, cz = p0[1] + (p1[1] - p0[1]) * t;
  let rem = Math.abs(delta);
  const dir = delta >= 0 ? 1 : -1;
  while (rem > 1e-6) {
    const target = dir > 0 ? pts[s + 1]! : pts[s]!;
    const dx = target[0] - cx, dz = target[1] - cz, d = Math.hypot(dx, dz);
    if (d >= rem) {
      const f = d > 1e-6 ? rem / d : 0;
      return { at: [cx + dx * f, cz + dz * f], heading: Math.atan2((pts[s + 1]![1] - pts[s]![1]), (pts[s + 1]![0] - pts[s]![0])) };
    }
    rem -= d; cx = target[0]; cz = target[1]; s += dir;
    if (s < 0 || s + 1 >= pts.length) return null;
  }
  return { at: [cx, cz], heading: Math.atan2(pts[s + 1]![1] - pts[s]![1], pts[s + 1]![0] - pts[s]![0]) };
}
