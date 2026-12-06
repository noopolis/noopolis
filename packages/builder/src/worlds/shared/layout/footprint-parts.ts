// The footprint of a framed place in pieces: its triangles, the convex parts of it inside a rectangle, a band cut
// across its long side by area, and the largest clear rectangle of a piece that a door can serve. Pure geometry in
// the plan frame (about its origin).
import { clipRing, earClip, inFootprint, rectInside, ringArea } from "./footprint-geometry.ts";
import type { Point2, Rect } from "./footprint-geometry.ts";
import type { PlaceFrame } from "./place-frame.ts";

interface BoxedTriangle { t: Point2[]; l: number; r: number; n: number; f: number }
const triangleCache = new WeakMap<readonly Point2[], BoxedTriangle[]>();
function boxedTriangles(frame: PlaceFrame): BoxedTriangle[] {
  const ring = frame.rings[0] ?? [];
  let cached = triangleCache.get(ring);
  if (!cached) {
    cached = earClip(ring).filter((t) => ringArea(t) > 1e-9).map((t) => ({
      t,
      l: Math.min(t[0][0], t[1][0], t[2][0]),
      r: Math.max(t[0][0], t[1][0], t[2][0]),
      n: Math.min(t[0][1], t[1][1], t[2][1]),
      f: Math.max(t[0][1], t[1][1], t[2][1]),
    }));
    triangleCache.set(ring, cached);
  }
  return cached;
}
/** The footprint as triangles. */
export const triangles = (frame: PlaceFrame): Point2[][] => boxedTriangles(frame).map((b) => b.t);
/** The convex parts of the footprint inside a rectangle. */
export function partsIn(frame: PlaceFrame, rect: Rect): Point2[][] {
  const [rl, rr, rn, rf] = rect, out: Point2[][] = [];
  for (const b of boxedTriangles(frame)) {
    if (b.r <= rl || b.l >= rr || b.f <= rn || b.n >= rf) continue;
    if (b.l >= rl && b.r <= rr && b.n >= rn && b.f <= rf) { out.push(b.t); continue; }
    const part = clipRing(b.t, rect);
    if (part.length >= 3 && ringArea(part) > 1e-6) out.push(part);
  }
  return out;
}
export const areaOf = (parts: readonly Point2[][]): number => parts.reduce((sum, part) => sum + ringArea(part), 0);

/** Cut a band of the footprint across its long side into strips whose areas follow `weights`, each reaching along
 * the run of hall `[doorLo, doorHi]` its doors can open on. */
export function cut(frame: PlaceFrame, [z0, z1]: [number, number], weights: readonly number[], [doorLo, doorHi]: [number, number]): [number, number][] {
  const band = partsIn(frame, [-Infinity, Infinity, z0, z1]);
  if (!band.length || !weights.length) return weights.map(() => [0, 0]);
  const xs = band.flat().map((p) => p[0]), left = Math.min(...xs), right = Math.max(...xs), total = areaOf(band);
  const areaTo = (x: number): number => areaOf(band.map((part) => clipRing(part, [left, x, z0, z1])));
  const sum = weights.reduce((s, w) => s + w, 0);
  const edges = [left];
  let share = 0;
  for (const w of weights.slice(0, -1)) {
    share += w / sum;
    let lo = edges.at(-1)!, hi = right;
    for (let i = 0; i < 28; i++) {
      const mid = (lo + hi) / 2;
      if (areaTo(mid) < total * share) lo = mid;
      else hi = mid;
    }
    edges.push((lo + hi) / 2);
  }
  const count = weights.length, reach = Math.min(.4, (doorHi - doorLo) / (count + 1));
  if (reach > 0) for (let i = 1; i < edges.length; i++) edges[i] = Math.min(doorHi - reach * (count - i), Math.max(doorLo + reach * i, edges[i]!));
  edges.push(right);
  return weights.map((_, i) => [edges[i]!, edges[i + 1]!]);
}

const margins = [0, .15, .3, .45, .6];

/** The largest clear rectangle of a strip [xa, xb] from its edge `edge` toward `far`, preferring one whose door, at
 * some x in `doors`, `reaches` its corridor in a straight line; null `reaches` asks for no door. Steps back from the
 * edge and in from the sides where the footprint cuts the strip. */
export function clearRect(rings: readonly (readonly Point2[])[], [xa, xb]: [number, number], edge: number, far: number,
  doors: [number, number], reaches: ((x: number, near: number) => boolean) | null): { rect: Rect; doorX: number; served: boolean } {
  const dir = Math.sign(edge - far) || 1, reach = Math.abs(edge - far), width = xb - xa, gap = Math.min(.06, width * .05);
  const whole: Rect = dir > 0 ? [xa, xb, far, edge] : [xa, xb, edge, far];
  const [doorLo, doorHi] = doors;
  const doorOf = (l: number, r: number, near: number): number | undefined => {
    const lowest = Math.max(l, doorLo), highest = Math.min(r, doorHi), centre = Math.min(highest, Math.max(lowest, (l + r) / 2));
    if (!reaches) return centre;
    return [centre, ...Array.from({ length: 9 }, (_, i) => lowest + (highest - lowest) * i / 8)]
      .find((x) => x >= lowest && x <= highest && reaches(x, near));
  };
  if (rectInside(whole, rings)) {
    const doorX = doorOf(xa, xb, edge);
    if (doorX !== undefined) return { rect: whole, doorX, served: true };
  }
  let best: { rect: Rect; doorX: number } | undefined, score = 0, fallback: Rect | undefined, largest = 0;
  for (const back of [0, .1, .2, .35, .5]) {
    const near = edge - dir * back * reach;
    for (const a of margins) for (const b of margins) {
      const l = xa + gap + width * a, r = xb - gap - width * b;
      if (a + b > .8 || r <= l) continue;
      const hi0 = reach * (1 - back), w = r - l, factor = 1 - back * .3;
      const maxArea = hi0 * w * Math.min(1, Math.min(hi0, w) / Math.max(hi0, w) * 3) * factor;
      if (maxArea <= score && maxArea <= largest) continue;
      const rect = (d: number): Rect => dir > 0 ? [l, r, near - d, near] : [l, r, near, near + d];
      let lo = 0, hi = hi0;
      for (let i = 0; i < 22; i++) {
        const mid = (lo + hi) / 2;
        if (rectInside(rect(mid), rings)) lo = mid;
        else hi = mid;
      }
      // The roomiest rectangle wins, a little less when it stands back from its door edge or is a sliver.
      const short = Math.min(lo, w), area = lo * w * Math.min(1, short / Math.max(lo, w) * 3) * factor;
      if (area > largest) [fallback, largest] = [rect(lo * .97), area];
      if (area <= score) continue;
      const doorX = doorOf(l, r, near);
      if (doorX === undefined) continue;
      best = { rect: rect(lo * .97), doorX };
      score = area;
    }
  }
  if (best) return { ...best, served: true };
  const mid = (xa + xb) / 2, half = width / 4, depth = Math.min(reach, .2);
  const rect: Rect = fallback ?? (dir > 0 ? [mid - half, mid + half, edge - depth, edge] : [mid - half, mid + half, edge, edge + depth]);
  return { rect, doorX: Math.min(doorHi, Math.max(doorLo, (rect[0] + rect[1]) / 2)), served: false };
}

/** Whether a straight walk from (x, near) to (x, to) stays on the footprint. */
export const walksTo = (rings: readonly (readonly Point2[])[], x: number, near: number, to: number): boolean =>
  [.02, .25, .5, .75, 1].every((t) => inFootprint([x, near + (to - near) * t], rings));
