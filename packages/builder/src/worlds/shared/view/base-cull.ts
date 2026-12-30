// Frustum and sun-shadow span culling for a city's base SceneMesh (per place/district).
// Districts outside both the camera frustum and the sun-shadow sweep submit zero triangles.
import type { AxisView, EyeProjection, SolidSpan, Vec3 } from "../layout/index.ts";
import { castsIntoView, eyeTileDistance, parallelDistance, type SceneMesh, type Span } from "../three/index.ts";

function pushMerged(out: Span[], from: number, to: number): void {
  if (to <= from) return;
  const last = out.at(-1);
  if (last && last[1] === from) out[out.length - 1] = [last[0], to];
  else out.push([from, to]);
}

function inCamera(camera: AxisView, span: SolidSpan): boolean {
  const eye = camera.perspective, seen = eye && span.skyline && eye.skyline ? { ...camera, perspective: { ...eye, far: eye.skyline } } : camera;
  return (eye
    ? eyeTileDistance(seen, span.box, span.floor, span.ceiling)
    : parallelDistance(camera, span.box, span.floor, span.ceiling, false)) !== undefined;
}

/** How far an eye must see to show the mesh's farthest tower; nothing when they all stand in its usual reach. */
export function skylineReach({ culledSpans }: SceneMesh, { eye, far }: EyeProjection): number | undefined {
  let reach = far;
  for (const { skyline, box: [l, r, n, f], ceiling } of culledSpans ?? []) if (skyline) {
    const [x = 0, y = 0, z = 0] = eye;
    reach = Math.max(reach, Math.hypot(Math.max(x - l, r - x), Math.max(z - n, f - z), ceiling - y));
  }
  return reach > far ? reach : undefined;
}

/** Filters `mesh.culledSpans` against `camera` and optional `sun`, keeping any un-indexed tail vertices visible. */
export function cullBaseSpans(
  mesh: SceneMesh,
  camera: AxisView,
  count: number,
  sun?: Vec3,
): { visible: Span[]; shadow: Span[] } {
  const indexed = mesh.culledSpans;
  if (!indexed?.length) return { visible: count > 0 ? [[0, count]] : [], shadow: [] };
  const visible: Span[] = [];
  const shadow: Span[] = [];
  let cursor = 0;
  for (const span of indexed) {
    if (span.first > cursor) pushMerged(visible, cursor, Math.min(span.first, count));
    const end = Math.min(span.end, count);
    if (end > span.first && !span.hidden) {
      if (inCamera(camera, span)) pushMerged(visible, span.first, end);
      else if (sun && castsIntoView(camera, sun, span.box, span.floor, span.ceiling)) pushMerged(shadow, span.first, end);
    }
    if (end > cursor) cursor = end;
  }
  if (cursor < count) pushMerged(visible, cursor, count);
  return { visible, shadow };
}

/** Intersects two sorted, non-overlapping span lists. */
export function intersectSpans(a: readonly Span[], b: readonly Span[]): Span[] {
  if (!a.length || !b.length) return [];
  const out: Span[] = [];
  let i = 0, j = 0;
  while (i < a.length && j < b.length) {
    const [a0, a1] = a[i]!, [b0, b1] = b[j]!;
    const lo = Math.max(a0, b0), hi = Math.min(a1, b1);
    if (hi > lo) pushMerged(out, lo, hi);
    if (a1 < b1) i++;
    else j++;
  }
  return out;
}

// Subtracts excluded vertex ranges (holes) from a list of visible spans.
export function subtractSpans(ranges: readonly Span[], holes: readonly Span[]): Span[] {
  if (!holes.length || !ranges.length) return [...ranges];
  const sorted = [...holes].filter(([a, b]) => b > a).sort((a, b) => a[0] - b[0]);
  if (!sorted.length) return [...ranges];
  const out: Span[] = [];
  for (const [start, end] of ranges) {
    let at = start;
    for (const [from, to] of sorted) {
      if (to <= at) continue;
      if (from >= end) break;
      if (from > at) out.push([at, from]);
      at = Math.max(at, to);
    }
    if (at < end) out.push([at, end]);
  }
  return out;
}
