// Where a face of an opened building's own solids stands, for the cut: a roof or other flat face, a wall inside the
// footprint (between the parts of a building mapped in parts), an exterior protrusion outside the footprint ring (such
// as a bridge leg or portico), or an outer wall and the way its outside faces in the plan.
import type { PlaceFrame, Point, Point2 } from "../layout/index.ts";
import { inFootprint, toPlan, wallEdges } from "../layout/index.ts";

export type Placing =
  | { kind: "flat" }
  | { kind: "inner" | "outer"; normal: Point2 }
  | { kind: "protruding"; normal: Point2; center: Point2 };

// How far inside the footprint's outline a wall running along it may stand and still be its outer wall: a facade set
// back behind steps, a podium's edge or a stylobate, or the inner face of a thick wall.
const INSET = .5;

// The outline's walls in the plan, each with its direction and length.
interface OutlineEdge { a: Point2; u: Point2; length: number }
const outlines = new WeakMap<PlaceFrame, OutlineEdge[]>();
function outlineOf(frame: PlaceFrame): OutlineEdge[] {
  let edges = outlines.get(frame);
  if (!edges) {
    edges = frame.rings.flatMap((ring) => wallEdges(ring).flatMap(([a, b]) => {
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return length > 1e-6 ? [{ a, u: [(b[0] - a[0]) / length, (b[1] - a[1]) / length] as Point2, length }] : [];
    }));
    outlines.set(frame, edges);
  }
  return edges;
}

// The direction to the outline wall a face runs along, within INSET of it, or nothing.
function outTo(frame: PlaceFrame, [cx, cz]: Point2, [tx, tz]: Point2): Point2 | undefined {
  let best: Point2 | undefined, near = INSET;
  for (const { a, u, length } of outlineOf(frame)) {
    if (Math.abs(u[0] * tz - u[1] * tx) > .25) continue;
    const along = (cx - a[0]) * u[0] + (cz - a[1]) * u[1], off = (cx - a[0]) * u[1] - (cz - a[1]) * u[0];
    if (along < 0 || along > length || Math.abs(off) >= near) continue;
    near = Math.abs(off);
    best = [-Math.sign(off) * u[1], Math.sign(off) * u[0]];
  }
  return best;
}

// A face in the plan (about the frame's origin) and its normal's parts across (nx, nz) and up (ny).
function inPlan(frame: PlaceFrame, points: readonly Point[]): { plan: number[][]; nx: number; ny: number; nz: number; flat: number } {
  const plan = points.map((p) => { const [x, y, z] = toPlan(frame, p); return [x - frame.x, y, z - frame.z]; });
  let nx = 0, ny = 0, nz = 0;
  plan.forEach((a, i) => {
    const b = plan[(i + 1) % plan.length]!;
    nx += (a[1]! - b[1]!) * (a[2]! + b[2]!);
    ny += (a[2]! - b[2]!) * (a[0]! + b[0]!);
    nz += (a[0]! - b[0]!) * (a[1]! + b[1]!);
  });
  return { plan, nx, ny, nz, flat: Math.hypot(nx, nz) };
}

export function placing(frame: PlaceFrame, points: readonly Point[]): Placing {
  const { plan, nx, ny, nz, flat } = inPlan(frame, points);
  if (flat < 1e-9 || Math.abs(ny) > flat) return { kind: "flat" };
  const cx = plan.reduce((sum, p) => sum + p[0]!, 0) / plan.length, cz = plan.reduce((sum, p) => sum + p[2]!, 0) / plan.length;
  const ahead = inFootprint([cx + nx / flat * .1, cz + nz / flat * .1], frame.rings), behind = inFootprint([cx - nx / flat * .1, cz - nz / flat * .1], frame.rings);
  if (ahead && behind) {
    // A wall set a little inside the outline, along it, is still the building's outer wall.
    const out = outTo(frame, [cx, cz], [-nz / flat, nx / flat]);
    if (out) return { kind: "outer", normal: out };
    // Orient inner-shaft normals outward from the plan centre so camera-facing shaft walls can peel open.
    const side = cx * nx + cz * nz >= 0 ? 1 : -1;
    return { kind: "inner", normal: [side * nx / flat, side * nz / flat] };
  }
  if (!ahead && !behind) {
    // A wall standing a little outside the outline, along it, is the building's outer wall too.
    const back = outTo(frame, [cx, cz], [-nz / flat, nx / flat]);
    if (back) return { kind: "outer", normal: [-back[0], -back[1]] };
    const out = cx * nx + cz * nz >= 0 ? 1 : -1;
    return { kind: "protruding", normal: [out * nx / flat, out * nz / flat], center: [cx, cz] };
  }
  const out = ahead ? -1 : 1, normal: Point2 = [out * nx / flat, out * nz / flat];
  // A wall facing another part of the footprint across a slot narrower than INSET stands between parts.
  if (inFootprint([cx + normal[0] * INSET, cz + normal[1] * INSET], frame.rings)) return { kind: "inner", normal };
  // A wall in a strip of footprint thinner than INSET, with outside both ways, faces out away from the plan centre.
  if (!inFootprint([cx - normal[0] * INSET, cz - normal[1] * INSET], frame.rings) && cx * normal[0] + cz * normal[1] < 0) {
    return { kind: "outer", normal: [-normal[0], -normal[1]] };
  }
  return { kind: "outer", normal };
}

// The shortest piece a wall is cut into where it runs past the end of the outline it stands on.
const PIECE = .05;

// The part of a face between two distances along it (vs: each corner's distance), cut on upright planes.
function between(points: readonly Point[], vs: readonly number[], lo: number, hi: number): Point[] {
  let pts: Point[] = [...points], at = [...vs];
  for (const [limit, keep] of [[lo, 1], [hi, -1]] as const) {
    const out: Point[] = [], outAt: number[] = [];
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % pts.length]!, vp = at[i]!, vq = at[(i + 1) % at.length]!;
      const pIn = (vp - limit) * keep >= 0, qIn = (vq - limit) * keep >= 0;
      if (pIn) { out.push(p); outAt.push(vp); }
      if (pIn !== qIn) {
        const f = (limit - vp) / (vq - vp);
        out.push(p.map((c, k) => c + ((q[k] ?? 0) - c) * f));
        outAt.push(limit);
      }
    });
    [pts, at] = [out, outAt];
  }
  return pts;
}

/** A face of the building's solids cut into the pieces that stand differently: a wall running along the outline and
 *  on behind a turret or a lower part's corner is its outer wall where it meets the outline and an inner wall where it
 *  does not. Each piece with its placing. */
export function placedPieces(frame: PlaceFrame, points: readonly Point[]): { points: Point[]; at: Placing }[] {
  const whole = [{ points: [...points], at: placing(frame, points) }];
  if (whole[0]!.at.kind === "flat") return whole;
  const { plan, nx, nz, flat } = inPlan(frame, points), u: Point2 = [-nz / flat, nx / flat], n: Point2 = [nx / flat, nz / flat];
  const vs = plan.map((p) => p[0]! * u[0] + p[2]! * u[1]), from = Math.min(...vs), to = Math.max(...vs);
  if (to - from < 3 * PIECE) return whole;
  const off = plan.reduce((sum, p) => sum + p[0]! * n[0] + p[2]! * n[1], 0) / plan.length;
  // Where the lines just either side of the face, and INSET either side of it, cross the outline: where what stands
  // beside it changes, and where it stops running along the outline.
  const cuts: number[] = [];
  for (const side of [.1, -.1, INSET, -INSET]) for (const ring of frame.rings) ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!, dx = b[0] - a[0], dz = b[1] - a[1], cross = u[0] * dz - u[1] * dx;
    if (Math.abs(cross) < 1e-9) return;
    const ox = n[0] * (off + side) - a[0], oz = n[1] * (off + side) - a[1];
    const v = (ox * dz - oz * dx) / -cross, w = (u[0] * oz - u[1] * ox) / cross;
    if (w >= 0 && w <= 1 && v > from + PIECE && v < to - PIECE) cuts.push(v);
  });
  if (!cuts.length) return whole;
  const stops = [from, ...cuts.sort((p, q) => p - q), to].filter((v, i, all) => i === 0 || v - all[i - 1]! >= PIECE);
  stops[stops.length - 1] = to;
  return stops.slice(1).flatMap((hi, i) => {
    const piece = between(points, vs, stops[i]!, hi);
    return piece.length >= 3 ? [{ points: piece, at: placing(frame, piece) }] : [];
  });
}
