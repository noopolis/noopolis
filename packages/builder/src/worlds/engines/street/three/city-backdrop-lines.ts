// Ribbon edges for ground and street detail strips.
import { DECK_WIDTHS } from "../layout/city-map-way-width.ts";
import type { WayKind } from "../layout/city-map-format.ts";
import type { Point2 } from "../../../shared/layout/index.ts";

export const backdropWayWidth = (kind: WayKind): number => DECK_WIDTHS[kind];

// Left and right edges of a ribbon of half width `half` around a line, shifted `offset` to the left (one shift, or one
// per point of a line with no repeated points), with mitred joins (bevel-limited) and, unless closed, ends pushed out
// by `cap`.
export function ribbonEdges(line: readonly Point2[], half: number, offset: number | readonly number[] = 0, closed = false, cap = 0): [Point2[], Point2[]] {
  const points = line.filter((p, i) => i === 0 || p[0] !== line[i - 1]![0] || p[1] !== line[i - 1]![1]);
  if (closed && points.length > 2 && points[0]![0] === points.at(-1)![0] && points[0]![1] === points.at(-1)![1]) points.pop();
  const n = points.length, left: Point2[] = [], right: Point2[] = [];
  if (n < 2) return [left, right];
  const normal = (a: Point2, b: Point2): Point2 => {
    const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz) || 1;
    return [-dz / length, dx / length];
  };
  for (let i = 0; i < n; i++) {
    const p = points[i]!;
    const before = i > 0 ? points[i - 1] : closed ? points[n - 1] : undefined;
    const after = i < n - 1 ? points[i + 1] : closed ? points[0] : undefined;
    const nIn = before ? normal(before, p) : undefined, nOut = after ? normal(p, after) : undefined;
    let mx = (nIn?.[0] ?? 0) + (nOut?.[0] ?? 0), mz = (nIn?.[1] ?? 0) + (nOut?.[1] ?? 0);
    const ml = Math.hypot(mx, mz) || 1;
    mx /= ml;
    mz /= ml;
    const ref = nOut ?? nIn!;
    const scale = 1 / Math.max(0.5, mx * ref[0] + mz * ref[1]);
    let px = p[0], pz = p[1];
    if (!closed && cap && (i === 0 || i === n - 1)) {
      const sign = i === 0 ? 1 : -1;
      px += sign * ref[1] * cap;
      pz -= sign * ref[0] * cap;
    }
    const shift = typeof offset === "number" ? offset : offset[i]!;
    left.push([px + mx * (shift + half) * scale, pz + mz * (shift + half) * scale]);
    right.push([px + mx * (shift - half) * scale, pz + mz * (shift - half) * scale]);
  }
  if (closed) {
    left.push(left[0]!);
    right.push(right[0]!);
  }
  return [left, right];
}
