// The red-light window doors on a backdrop wall: the wall's pieces are cut at the edges of each mapped room's bay
// (layout/city-map-window-rooms.ts), so only that bay carries the facade code's red bit and the shader draws its door
// and neon there, and nowhere else on the wall.
import type { Point2 } from "../../../shared/layout/index.ts";

const distance = (a: Point2, b: Point2): number => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** `points` (a run along the edge from corner `a`) with a point added wherever a red column of width `bay` starts or ends. */
export function cutAtColumns(points: readonly Point2[], a: Point2, bay: number, columns: ReadonlySet<number> | undefined): Point2[] {
  if (!columns?.size || points.length < 2) return [...points];
  const out: Point2[] = [points[0]!];
  for (let j = 0; j + 1 < points.length; j++) {
    const p = points[j]!, r = points[j + 1]!, tp = distance(a, p) / bay, tr = distance(a, r) / bay;
    const cuts = [...columns].flatMap((column) => [column, column + 1]).filter((t) => t > tp + 1e-4 && t < tr - 1e-4).sort((x, y) => x - y);
    for (const t of cuts) {
      const f = (t - tp) / (tr - tp);
      out.push([p[0] + (r[0] - p[0]) * f, p[1] + (r[1] - p[1]) * f]);
    }
    out.push(r);
  }
  return out;
}

/** Whether the piece from p to r lies in one of the red columns. */
export const inRedColumn = (a: Point2, p: Point2, r: Point2, bay: number, columns: ReadonlySet<number> | undefined): boolean =>
  !!columns?.has(Math.floor((distance(a, p) + distance(a, r)) / 2 / bay));
