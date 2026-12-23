// Pure 2D polygon and polyline clipping in the x/z ground plane for cropping a real city's map to a declared area.
// Pure layout geometry (no DOM, no three.js).
import type { MapBox } from "./city-map-buildings.ts";
import { pointInRing } from "./city-map-plane.ts";
import type { Point2 } from "./street-path-types.ts";

// Well past the nudge a clip outline's points get, so edges this far apart never cross.
const BOX_SLACK = 1e-6;

const cross = (o: Point2, a: Point2, b: Point2): number =>
  (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

/** Signed area of a ring in the x/z plane (positive for counter-clockwise rings). */
export const signedArea = (ring: readonly Point2[]): number => {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]!, q = ring[(i + 1) % ring.length]!;
    area += p[0] * q[1] - q[0] * p[1];
  }
  return area / 2;
};

/** Returns a ring oriented counter-clockwise when `outer` is true, or clockwise when false. */
export const orientRing = (ring: readonly Point2[], outer: boolean): Point2[] =>
  (signedArea(ring) > 0) === outer ? [...ring] : [...ring].reverse();

/** True when a counter-clockwise simple polygon has no reflex (concave) corners. */
export function isConvexRing(ring: readonly Point2[]): boolean {
  const n = ring.length;
  if (n < 3) return false;
  for (let i = 0; i < n; i++) {
    if (cross(ring[i]!, ring[(i + 1) % n]!, ring[(i + 2) % n]!) < -1e-9) return false;
  }
  return true;
}

/** Whether two axis-aligned [minX, maxX, minZ, maxZ] boxes overlap. */
export const boxesOverlap = (a: Readonly<MapBox>, b: Readonly<MapBox>): boolean =>
  a[0] <= b[1] && a[1] >= b[0] && a[2] <= b[3] && a[3] >= b[2];

/** Whether a point lies inside an axis-aligned [minX, maxX, minZ, maxZ] box. */
export const pointInBox = (p: Point2, box: MapBox): boolean =>
  p[0] >= box[0] && p[0] <= box[1] && p[1] >= box[2] && p[1] <= box[3];

const insideEdge = (clip: readonly Point2[], i: number, p: Point2): boolean =>
  cross(clip[i]!, clip[(i + 1) % clip.length]!, p) >= 0;

function intersectLines(a: Point2, b: Point2, c: Point2, d: Point2): Point2 {
  const rx = b[0] - a[0], rz = b[1] - a[1], sx = d[0] - c[0], sz = d[1] - c[1];
  const denom = rx * sz - rz * sx;
  if (Math.abs(denom) < 1e-12) return a;
  const t = ((c[0] - a[0]) * sz - (c[1] - a[1]) * sx) / denom;
  return [a[0] + rx * t, a[1] + rz * t];
}

function segHit(a: Point2, b: Point2, c: Point2, d: Point2): [number, number] | null {
  const rx = b[0] - a[0], rz = b[1] - a[1], sx = d[0] - c[0], sz = d[1] - c[1];
  const denom = rx * sz - rz * sx;
  if (Math.abs(denom) < 1e-12) return null;
  const qx = c[0] - a[0], qz = c[1] - a[1];
  const t = (qx * sz - qz * sx) / denom, u = (qx * rz - qz * rx) / denom;
  return t > 0 && t < 1 && u > 0 && u < 1 ? [t, u] : null;
}

/** Clips a polygon to a convex counter-clockwise outline (Sutherland-Hodgman). */
export function clipConvexPolygon(subject: readonly Point2[], clip: readonly Point2[]): Point2[] {
  let out: Point2[] = [...subject];
  for (let i = 0; i < clip.length && out.length; i++) {
    const input = out, a = clip[i]!, b = clip[(i + 1) % clip.length]!;
    out = [];
    for (let j = 0; j < input.length; j++) {
      const p = input[j]!, q = input[(j + 1) % input.length]!;
      const pIn = insideEdge(clip, i, p), qIn = insideEdge(clip, i, q);
      if (pIn) out.push(p);
      if (pIn !== qIn) out.push(intersectLines(p, q, a, b));
    }
  }
  return out;
}

/** Clips a counter-clockwise polygon to any simple counter-clockwise outline (convex or concave). */
export function clipPolygonPieces(subject: readonly Point2[], clip: readonly Point2[], convex = isConvexRing(clip)): Point2[][] {
  if (subject.length < 3 || clip.length < 3) return [];
  if (convex) {
    const one = clipConvexPolygon(subject, clip);
    return one.length >= 3 ? [one] : [];
  }
  const pieces = tracePieces(subject, clip);
  if (pieces) return pieces;
  if (pointInRing(subject[0]!, clip)) return [[...subject]];
  if (pointInRing(clip[0]!, subject)) return [[...clip]];
  return [];
}

/** A counter-clockwise polygon less a counter-clockwise cut (any simple shape): the pieces left, and the cut itself as
 *  a hole when it lies wholly inside. */
export function subtractPolygon(subject: readonly Point2[], cut: readonly Point2[]): { pieces: Point2[][]; hole?: Point2[] } {
  if (subject.length < 3 || cut.length < 3) return { pieces: [[...subject]] };
  // Inside the cut turned clockwise is outside the cut, so tracing their overlap traces the difference.
  const pieces = tracePieces(subject, [...cut].reverse());
  if (pieces) return { pieces };
  if (pointInRing(subject[0]!, cut)) return { pieces: [] };
  return pointInRing(cut[0]!, subject) ? { pieces: [[...subject]], hole: [...cut] } : { pieces: [[...subject]] };
}

// The pieces of a polygon inside a simple outline, traced along their crossings (Greiner-Hormann): null where the
// two never cross.
function tracePieces(subject: readonly Point2[], clip: readonly Point2[]): Point2[][] | null {
  const cRing: Point2[] = clip.map(([x, z], i) => [x + ((i * 7 + 3) % 11 - 5) * 1.1e-7, z + ((i * 13 + 5) % 11 - 5) * 1.3e-7]);
  interface Node { p: Point2; xing: boolean; entry: boolean; visited: boolean; next?: Node; twin?: Node }
  const sLists: { t: number; node: Node }[][] = subject.map(() => []);
  const cLists: { u: number; node: Node }[][] = cRing.map(() => []);
  let crossings = 0;
  // Only an outline edge whose box meets an edge's box can cross it, so a river bank thousands of points long is
  // tested against a square's edges only where it passes them. The edges kept stay in order, so the crossings are
  // found in the same order as testing them all.
  const near = (a: Point2, b: Point2, edges: readonly number[]): number[] => edges.filter((j) => {
    const c = cRing[j]!, d = cRing[(j + 1) % cRing.length]!;
    return Math.max(c[0], d[0]) >= Math.min(a[0], b[0]) - BOX_SLACK && Math.min(c[0], d[0]) <= Math.max(a[0], b[0]) + BOX_SLACK
      && Math.max(c[1], d[1]) >= Math.min(a[1], b[1]) - BOX_SLACK && Math.min(c[1], d[1]) <= Math.max(a[1], b[1]) + BOX_SLACK;
  });
  let l = Infinity, r = -Infinity, n = Infinity, f = -Infinity;
  for (const [x, z] of subject) { l = Math.min(l, x); r = Math.max(r, x); n = Math.min(n, z); f = Math.max(f, z); }
  const reach = near([l, n], [r, f], cRing.map((_, j) => j));
  for (let i = 0; i < subject.length; i++) {
    const a = subject[i]!, b = subject[(i + 1) % subject.length]!;
    for (const j of near(a, b, reach)) {
      const c = cRing[j]!, d = cRing[(j + 1) % cRing.length]!;
      const hit = segHit(a, b, c, d);
      if (!hit) continue;
      const [t, u] = hit;
      const p: Point2 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      const entry = cross(c, d, b) > 0;
      const sn: Node = { p, xing: true, entry, visited: false };
      const cn: Node = { p, xing: true, entry, visited: false, twin: sn };
      sn.twin = cn;
      sLists[i]!.push({ t, node: sn });
      cLists[j]!.push({ u, node: cn });
      crossings++;
    }
  }
  if (crossings === 0) return null;
  const buildLoop = (ring: readonly Point2[], lists: { t?: number; u?: number; node: Node }[][]): Node[] => {
    const nodes: Node[] = [];
    for (let i = 0; i < ring.length; i++) {
      nodes.push({ p: ring[i]!, xing: false, entry: false, visited: false });
      const items = lists[i]!.sort((a, b) => (a.t ?? a.u ?? 0) - (b.t ?? b.u ?? 0));
      for (const item of items) nodes.push(item.node);
    }
    for (let i = 0; i < nodes.length; i++) nodes[i]!.next = nodes[(i + 1) % nodes.length]!;
    return nodes;
  };
  const sNodes = buildLoop(subject, sLists);
  buildLoop(cRing, cLists);
  const pieces: Point2[][] = [];
  for (const start of sNodes) {
    if (!start.xing || !start.entry || start.visited) continue;
    const out: Point2[] = [];
    let cur: Node = start, onSubject = true;
    for (let guard = 0; guard < sNodes.length + cRing.length + crossings * 4 + 8; guard++) {
      cur.visited = true;
      if (cur.twin) cur.twin.visited = true;
      out.push(cur.p);
      cur = cur.next!;
      if (cur.xing) {
        if (cur === start || cur.twin === start) break;
        if ((onSubject && !cur.entry) || (!onSubject && cur.entry)) {
          cur = cur.twin!;
          onSubject = !onSubject;
        }
      }
      if (cur === start) break;
    }
    if (out.length >= 3 && Math.abs(signedArea(out)) > 1e-6) pieces.push(out);
  }
  return pieces;
}

export interface ClippedRun {
  points: Point2[];
  layers?: number[] | undefined;
}

/** Clips a polyline (and optional per-vertex elevation layers) to a simple counter-clockwise outline. */
export function clipLineWithLayers(
  line: readonly Point2[],
  clip: readonly Point2[],
  layers?: readonly number[],
  convex = isConvexRing(clip),
): ClippedRun[] {
  const runs: ClippedRun[] = [];
  let runPts: Point2[] = [];
  let runLayers: number[] | undefined = layers ? [] : undefined;
  const flush = (): void => {
    if (runPts.length > 1) runs.push({ points: runPts, ...(runLayers && { layers: runLayers }) });
    runPts = [];
    if (layers) runLayers = [];
  };
  const pushSeg = (a: Point2, b: Point2, t0: number, t1: number, la: number, lb: number): void => {
    if (!runPts.length || t0 > 0) {
      flush();
      runPts = [a];
      if (runLayers) runLayers = [t0 < 0.5 ? la : lb];
    }
    runPts.push(b);
    if (runLayers) runLayers.push(t1 > 0.5 ? lb : la);
    if (t1 < 1) flush();
  };

  if (convex) {
    for (let i = 0; i + 1 < line.length; i++) {
      const a0 = line[i]!, b0 = line[i + 1]!;
      let t0 = 0, t1 = 1, keep = true;
      for (let e = 0; e < clip.length && keep; e++) {
        const c = clip[e]!, d = clip[(e + 1) % clip.length]!;
        const fa = cross(c, d, a0), fb = cross(c, d, b0);
        if (fa < 0 && fb < 0) keep = false;
        else if (fa < 0) t0 = Math.max(t0, fa / (fa - fb));
        else if (fb < 0) t1 = Math.min(t1, fa / (fa - fb));
      }
      if (!keep || t0 >= t1) { flush(); continue; }
      const at = (t: number): Point2 => [a0[0] + (b0[0] - a0[0]) * t, a0[1] + (b0[1] - a0[1]) * t];
      pushSeg(at(t0), at(t1), t0, t1, layers?.[i] ?? 0, layers?.[i + 1] ?? 0);
    }
    flush();
    return runs;
  }

  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i]!, b = line[i + 1]!;
    const ts: number[] = [0, 1];
    for (let e = 0; e < clip.length; e++) {
      const c = clip[e]!, d = clip[(e + 1) % clip.length]!;
      const rx = b[0] - a[0], rz = b[1] - a[1], sx = d[0] - c[0], sz = d[1] - c[1];
      const denom = rx * sz - rz * sx;
      if (Math.abs(denom) < 1e-12) continue;
      const t = ((c[0] - a[0]) * sz - (c[1] - a[1]) * sx) / denom;
      const u = ((c[0] - a[0]) * rz - (c[1] - a[1]) * rx) / denom;
      if (t > 1e-9 && t < 1 - 1e-9 && u >= -1e-9 && u <= 1 + 1e-9) ts.push(t);
    }
    ts.sort((x, y) => x - y);
    const at = (t: number): Point2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    for (let k = 0; k + 1 < ts.length; k++) {
      const t0 = ts[k]!, t1 = ts[k + 1]!;
      if (t1 - t0 < 1e-9) continue;
      if (!pointInRing(at((t0 + t1) / 2), clip)) { flush(); continue; }
      pushSeg(at(t0), at(t1), t0, t1, layers?.[i] ?? 0, layers?.[i + 1] ?? 0);
    }
  }
  flush();
  return runs;
}

/** Clips a polyline to a simple counter-clockwise outline, returning the runs lying inside it. */
export const clipLine = (line: readonly Point2[], clip: readonly Point2[], convex = isConvexRing(clip)): Point2[][] =>
  clipLineWithLayers(line, clip, undefined, convex).map((run) => run.points);
