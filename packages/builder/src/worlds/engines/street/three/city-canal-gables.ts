// The close-up dressing of a house with a real roof (city-map-roof-model.ts, from the 3D BAG: a Dutch building) in the
// street detail: the period gable its front wall stands up to over the roof line (city-gable-shapes.ts) with a pale
// stone coping, the hoisting beam under its top, and a chimney on its ridge. The front is a gable end that faces a
// street: an outer wall the roof rises to a ridge in the middle of and falls from again, with a road beyond it.
import { GROUND_Y } from "../layout/city-map-levels.ts";
import type { MapBuilding } from "../layout/city-map-data.ts";
import { gableOutline, gableShape, overRoof } from "../layout/city-gable-shapes.ts";
import { roofBreaks, roofHeight, runHeights, type RoofModel } from "../layout/city-map-roof-model.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { rgb, wallLight, type BackdropSink, type Point3, type Rgb } from "./city-backdrop-sink.ts";
import type { DetailIndex } from "./city-detail-index.ts";

/** A house's front gable: its wall from `a` along `along` for `width`, facing out along `normal`, the roof line over it
 *  ((u, height) points), its eaves' and ridge's height over the ground and how deep the house runs behind it. */
export interface FrontGable { a: Point2; along: Point2; normal: Point2; width: number; profile: Point2[]; eave: number; rise: number; ridge: number; depth: number }

const COPING = rgb("#d8cdb6"), BEAM = rgb("#3b3229"), CHIMNEY = rgb("#5d3429");
// How far (units) the gable plate stands proud of the wall, the coping's depth, and the reach a dressing takes past
// the footprint (the beam's).
const PROUD = 0.02, CAP = 0.07, BEAM_OUT = 0.42;
export const GABLE_REACH = BEAM_OUT + 0.05;
// Only houses built in these years carry beams and chimneys.
const OLD = 1550, BEAMS_UNTIL = 1900;
export const CHIMNEYS_UNTIL = 1940;

/** Whether a building may be dressed: a dated house, shop or warehouse of the canal-house years with a real roof. */
export const dressable = (b: MapBuilding): boolean =>
  !!b.roofModel && b.year >= OLD && b.year < CHIMNEYS_UNTIL && (b.use === "house" || b.use === "shop" || b.use === "works");
/** How far (units) a dressing stands over its house's roof: a gable over the ridge, a chimney over the roof. */
export const GABLE_RISE = 0.7;

/** The gable end of a house nearest a road beyond it, if its roof rises to a ridge over its middle. */
export function frontGable(index: DetailIndex, building: MapBuilding, model: RoofModel): FrontGable | undefined {
  const ring = building.rings[0] ?? [];
  let best: FrontGable | undefined, nearest = Infinity;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!, dx = b[0] - a[0], dz = b[1] - a[1], width = Math.hypot(dx, dz);
    if (width < 1.2 || width > 5.5) return;
    const nx = dz / width, nz = -dx / width, mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
    if (index.inBuilding(mx + nx * 0.35, mz + nz * 0.35)) return;
    const road = index.nearestRoad(mx, mz, 12);
    if (!road || road.distance >= nearest || (road.foot[0] - mx) * nx + (road.foot[1] - mz) * nz <= 0) return;
    const points = roofBreaks(model, a, b), profile: Point2[] = [], u = (p: Point2): number => Math.hypot(p[0] - a[0], p[1] - a[1]);
    for (let k = 0; k + 1 < points.length; k++) {
      const [h0, h1] = runHeights(model, points[k]!, points[k + 1]!);
      profile.push([u(points[k]!), h0], [u(points[k + 1]!), h1]);
    }
    const first = profile[0]![1], last = profile[profile.length - 1]![1], eave = (first + last) / 2;
    const peak = profile.reduce((top, p) => p[1] > top[1] ? p : top, profile[0]!), rise = peak[1] - eave;
    if (Math.abs(first - last) > 0.3 || rise < 0.8 || Math.abs(peak[0] / width - 0.5) > 0.2) return;
    const depth = Math.max(...ring.map((p) => (a[0] - p[0]) * nx + (a[1] - p[1]) * nz));
    best = { a, along: [dx / width, dz / width], normal: [nx, nz], width, profile, eave, rise, ridge: peak[0], depth };
    nearest = road.distance;
  });
  return best;
}

// A box from `foot` (scene points of its floor's four corners, counter-clockwise from above) up `height`: its top and
// sides, the floor left out.
export function box(sink: BackdropSink, foot: readonly Point3[], height: number, color: Rgb): void {
  const up = foot.map(([x, y, z]): Point3 => [x, y + height, z]);
  sink.quad(up[0]!, up[3]!, up[2]!, up[1]!, color, 1);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4, [x0, , z0] = foot[i]!, [x1, , z1] = foot[j]!, l = Math.hypot(x1 - x0, z1 - z0) || 1;
    sink.quad(foot[i]!, foot[j]!, up[j]!, up[i]!, color, wallLight((z1 - z0) / l, -(x1 - x0) / l));
  }
}

/** Dresses one house's front gable in its wall colour, its beam and chimney; false when it turns no gable to a road. */
export function drawCanalHouse(sink: BackdropSink, index: DetailIndex, building: MapBuilding, model: RoofModel, wall: Rgb, seed: number): boolean {
  const front = dressable(building) ? frontGable(index, building, model) : undefined;
  if (!front) return false;
  const { a, along: [ux, uz], normal: [nx, nz], width, eave, rise } = front, y0 = GROUND_Y + eave;
  const at = (u: number, v: number, out = PROUD): Point3 => [a[0] + ux * u + nx * out, y0 + v, a[1] + uz * u + nz * out];
  const light = wallLight(nx, nz), shape = gableShape(building.year, building.use, seed, width);
  if (shape) {
    const roof = front.profile.map(([u, h]): Point2 => [u, h - eave]);
    for (const [p, q, r, s] of overRoof(gableOutline(shape, width, rise), roof)) {
      // The body in the wall's colour, the coping along its top.
      const p2: Point2 = [p[0], Math.max(p[1], s[1] - CAP)], q2: Point2 = [q[0], Math.max(q[1], r[1] - CAP)];
      sink.quad(at(...p), at(...q), at(...q2), at(...p2), wall, light);
      sink.quad(at(...p2), at(...q2), at(...r), at(...s), COPING, light);
    }
  }
  if (building.year < BEAMS_UNTIL) {
    const u = front.ridge, v = rise * 0.78, w = 0.035;
    box(sink, [at(u - w, v, 0), at(u + w, v, 0), at(u + w, v, BEAM_OUT), at(u - w, v, BEAM_OUT)].reverse(), 0.08, BEAM);
  }
  if (building.year < CHIMNEYS_UNTIL) {
    // On the ridge, three quarters of the way back.
    const back = front.depth * 0.75, cx = a[0] + ux * front.ridge - nx * back, cz = a[1] + uz * front.ridge - nz * back;
    const h = roofHeight(model, cx, cz);
    if (h > eave + rise * 0.6) {
      const y = GROUND_Y + h - 0.1, s = 0.11, t = 0.16;
      const corner = (i: number, j: number): Point3 => [cx + ux * s * i + nx * t * j, y, cz + uz * s * i + nz * t * j];
      box(sink, [corner(-1, 1), corner(1, 1), corner(1, -1), corner(-1, -1)], 0.6, CHIMNEY);
    }
  }
  return true;
}
