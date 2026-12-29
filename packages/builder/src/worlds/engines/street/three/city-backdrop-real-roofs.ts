// A map building's real roof (layout/city-map-roof-model.ts, from the city's 3D building model) in the backdrop's
// buffers: each plane laid with the cover its pitch takes (city-roof-covers.ts) and lit by the way it faces, and the
// upright sides of dormers, raised wings and set-back storeys in the wall colour; for the street detail, caps along its
// ridges and hips. The
// walls along the footprint follow the same roof line (`realRoofRun`), so walls and roof meet with no gap.
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { finishSteps, type WorkSteps } from "../../../core/index.ts";
import { drawRoofModelInSteps, planeLight, type RoofFaces } from "../layout/city-map-roof-draw.ts";
import { roofBreaks, runHeights, planeAt, type RoofModel, type RoofPlane } from "../layout/city-map-roof-model.ts";
import { roofRidges } from "../layout/city-map-roof-ridges.ts";
import { projectOnSegment } from "../layout/city-map-plane.ts";
import { inFootprint, type Point2 } from "../../../shared/layout/index.ts";
import { triangulate, wallLight, type BackdropSink, type Point3, type Rgb } from "./city-backdrop-sink.ts";
import type { RoofCoverId } from "../../../shared/three/index.ts";
import { coverOf, PITCHED, type RoofCovers } from "./city-roof-covers.ts";

// A ridge cap's half width across the ridge and how far it stands over it (units).
const CAP_HALF = 0.07, CAP_RISE = 0.035;
// How tall (units) an upright side's end must stand to draw: below it, float noise at a plane crossing.
const TAPER = 1e-4;
// A step between two surveyed faces lower than this (units, about a metre) has no wall of its own.
const LOW_STEP = 0.45;

/** A footprint edge split where the roof line over it folds or steps. */
export const realRoofBreaks = (model: RoofModel, a: Point2, b: Point2): Point2[] => roofBreaks(model, a, b);

/** The roof line's height (scene y) at either end of one run between two breaks. */
export function realRoofRun(model: RoofModel, p: Point2, r: Point2): [number, number] {
  const [hp, hr] = runHeights(model, p, r);
  return [GROUND_Y + hp, GROUND_Y + hr];
}

const slopeOf = (plane: RoofPlane): number => Math.hypot(plane.gx, plane.gz);

/** Draws a roof's upright side itself, or returns false to leave it a plain wall. */
export type RealRoofSide = (...side: Parameters<RoofFaces["side"]>) => boolean;

/** The roof's slopes and the upright sides where one part stands over another: what `side` draws, else plain walls. */
export const drawRealRoof = (...args: Parameters<typeof drawRealRoofInSteps>): void => finishSteps(drawRealRoofInSteps(...args));

/** The same, in steps (drawRoofModelInSteps). */
export function* drawRealRoofInSteps(sink: BackdropSink, model: RoofModel, rings: readonly (readonly Point2[])[], wall: Rgb, covers: RoofCovers,
  side?: RealRoofSide): WorkSteps<void> {
  yield* drawRoofModelInSteps(model, rings, GROUND_Y, {
    slope: (a, b, c, plane, piece) => {
      const { color, cover } = piece?.paint ?? coverOf(covers, slopeOf(plane));
      sink.slope(a, b, c, color, planeLight(plane), { cover: cover as RoofCoverId, gx: plane.gx, gz: plane.gz });
    },
    side: (p, r, lo, hi, piece) => {
      // A low step between two surveyed faces is a flashing or a parapet in the roof's own colour, not a storey's wall.
      const low = piece.paint && Math.max(hi[0] - lo[0], hi[1] - lo[1]) < LOW_STEP, color = low ? piece.paint!.color : wall;
      if ((!low && side?.(p, r, lo, hi, piece)) || (Math.fround(p[0]) === Math.fround(r[0]) && Math.fround(p[1]) === Math.fround(r[1]))) return;
      const dx = r[0] - p[0], dz = r[1] - p[1], length = Math.hypot(dx, dz) || 1, light = 0.9 * wallLight(dz / length, -dx / length);
      // At a taper only the triangle on the tall end has area: an end shorter than TAPER closes on its foot.
      const tallP = hi[0] - lo[0] > TAPER, tallR = hi[1] - lo[1] > TAPER;
      // Upright, a low step turned from the sun is a dark crack in a light roof: it leans out like the fillet that
      // carries the covering up over such a step, wherever its foot stays on the house.
      const lean = (q: Point2, high: number): Point2 => [q[0] + dz / length * high, q[1] - dx / length * high];
      const lp = lean(p, hi[0] - lo[0]), lr = lean(r, hi[1] - lo[1]);
      // Read a hair inside its ends, which may lie on the house's own walls.
      const inside = ([ax, az]: Point2, [bx, bz]: Point2): boolean => inFootprint([ax + 0.02 * (bx - ax), az + 0.02 * (bz - az)], rings);
      const [fp, fr] = low && inside(lp, lr) && inside(lr, lp) ? [lp, lr] : [p, r];
      const p0 = [fp[0], lo[0], fp[1]] as const, r0 = [fr[0], lo[1], fr[1]] as const;
      const r1 = [r[0], tallR ? hi[1] : lo[1], r[1]] as const, p1 = [p[0], tallP ? hi[0] : lo[0], p[1]] as const;
      if (tallR) sink.triangle(p0, r0, r1, color, light);
      if (tallP) sink.triangle(p0, r1, p1, color, light);
    },
  }, triangulate);
}

/** Caps along the roof's pitched ridges and hips, each ending where its sides would pass the footprint's walls: a step
 *  a piece of the roof. */
export function* drawRidgeCapsInSteps(sink: BackdropSink, model: RoofModel, rings: readonly (readonly Point2[])[], covers: RoofCovers): WorkSteps<void> {
  for (const ridges of roofRidges(model, rings)) {
    for (const { a, b, planes: [p, q] } of ridges) {
      if (slopeOf(p) < PITCHED && slopeOf(q) < PITCHED) continue;
      drawCap(sink, ...trimmed(a, b, rings), p, q, covers.ridge);
    }
    yield;
  }
}

// A ridge drawn back from either end until the cap's sides there stand over the footprint: a ridge meeting a wall
// askew would hang the cap's corner past it, over the neighbour's roof.
function trimmed(a: Point2, b: Point2, rings: readonly (readonly Point2[])[]): [Point2, Point2] {
  const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz) || 1, ex = -dz / length * CAP_HALF, ez = dx / length * CAP_HALF;
  const over = (t: number): boolean => [1, -1].every((s) => {
    const q: Point2 = [a[0] + dx * t + ex * s, a[1] + dz * t + ez * s];
    return inFootprint(q, rings) || rings.some((ring) => ring.some((c, i) => projectOnSegment(q, c, ring[(i + 1) % ring.length]!).distance < 0.005));
  });
  const step = 0.02 / length;
  let t0 = 0, t1 = 1;
  while (t0 < t1 && !over(t0)) t0 += step;
  while (t1 > t0 && !over(t1)) t1 -= step;
  return [[a[0] + dx * t0, a[1] + dz * t0], [a[0] + dx * t1, a[1] + dz * t1]];
}

// A ridge cap from a to b: a low tent over the crease, each side on the plane below it.
function drawCap(sink: BackdropSink, a: Point2, b: Point2, p: RoofPlane, q: RoofPlane, color: Rgb): void {
  const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
  if (length < 1e-6) return;
  const ex = -dz / length * CAP_HALF, ez = dx / length * CAP_HALF;
  const on = (x: number, z: number): number => GROUND_Y + Math.min(planeAt(p, x, z), planeAt(q, x, z)) + 0.008;
  const side = (o: Point2, s: number): Point3 => [o[0] + ex * s, on(o[0] + ex * s, o[1] + ez * s), o[1] + ez * s];
  const top = (o: Point2): Point3 => [o[0], GROUND_Y + planeAt(p, o[0], o[1]) + CAP_RISE, o[1]];
  // The side over the plane lower to that side takes that plane's light.
  const lit = (s: number): number => {
    const x = (a[0] + b[0]) / 2 + ex * s, z = (a[1] + b[1]) / 2 + ez * s;
    return planeLight(planeAt(p, x, z) <= planeAt(q, x, z) ? p : q);
  };
  sink.quad(side(a, 1), side(b, 1), top(b), top(a), color, lit(1));
  sink.quad(side(b, -1), side(a, -1), top(a), top(b), color, lit(-1));
}
