// Line and ring thinning for a paged city's overview (city-map-overview.ts): Douglas-Peucker within `tolerance`
// units, keeping a ring's last point apart from its first.
import type { P } from "./city-map-geometry.ts";

function distance(p: P, a: P, b: P): number {
  const dx = b[0] - a[0], dz = b[1] - a[1], len = dx * dx + dz * dz;
  if (!len) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / len));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz);
}

/** The points of a line (or a ring, `closed`) that hold its shape within `tolerance`. */
export function simplifyLine(points: readonly P[], tolerance: number, closed: boolean): P[] {
  if (points.length <= (closed ? 4 : 2)) return [...points];
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [from, to] = stack.pop()!;
    let worst = -1, far = 0;
    for (let i = from + 1; i < to; i++) {
      const d = distance(points[i]!, points[from]!, points[to]!);
      if (d > far) [far, worst] = [d, i];
    }
    if (worst >= 0 && far > tolerance) {
      keep[worst] = 1;
      stack.push([from, worst], [worst, to]);
    }
  }
  // A ring split at its first point keeps its farthest point too, so it never folds to a line.
  if (closed) {
    let worst = 0, far = -1;
    points.forEach((p, i) => { const d = Math.hypot(p[0] - points[0]![0], p[1] - points[0]![1]); if (d > far) [far, worst] = [d, i]; });
    keep[worst] = 1;
  }
  const out = points.filter((_, i) => keep[i]);
  return closed && out.length < 3 ? [...points] : out;
}
