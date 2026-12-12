// A map building's real roof (layout/city-map-roof-model.ts, from the city's 3D building model) in the backdrop's
// buffers: slopes in the roof colour the backdrop gives pitched roofs, flat stretches in its flat roof colour, each lit
// by the way it faces, and the upright sides of dormers, raised wings and set-back storeys in the wall colour. The
// walls along the footprint follow the same roof line (`realRoofRun`), so walls and roof meet with no gap.
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { drawRoofModel, planeLight } from "../layout/city-map-roof-draw.ts";
import { roofBreaks, runHeights, type RoofModel } from "../layout/city-map-roof-model.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { wallLight, type BackdropSink, type Rgb } from "./city-backdrop-sink.ts";

// A plane this steep or more (rise over run) is a slope; flatter ones take the flat roof colour.
const PITCHED = 0.2;

/** A footprint edge split where the roof line over it folds or steps. */
export const realRoofBreaks = (model: RoofModel, a: Point2, b: Point2): Point2[] => roofBreaks(model, a, b);

/** The roof line's height (scene y) at either end of one run between two breaks. */
export function realRoofRun(model: RoofModel, p: Point2, r: Point2): [number, number] {
  const [hp, hr] = runHeights(model, p, r);
  return [GROUND_Y + hp, GROUND_Y + hr];
}

/** The roof's slopes and, when `sides`, the upright sides where one part stands over another. */
export function drawRealRoof(sink: BackdropSink, model: RoofModel, rings: readonly (readonly Point2[])[], wall: Rgb, pitched: Rgb, flat: Rgb,
  sides = true): void {
  drawRoofModel(model, rings, GROUND_Y, {
    slope: (a, b, c, plane) => sink.triangle(a, b, c, Math.hypot(plane.gx, plane.gz) >= PITCHED ? pitched : flat, planeLight(plane)),
    side: (p, r, lo, hi) => {
      if (!sides) return;
      const dx = r[0] - p[0], dz = r[1] - p[1], length = Math.hypot(dx, dz) || 1, light = 0.9 * wallLight(dz / length, -dx / length);
      const p0 = [p[0], lo[0], p[1]] as const, r0 = [r[0], lo[1], r[1]] as const, r1 = [r[0], hi[1], r[1]] as const, p1 = [p[0], hi[0], p[1]] as const;
      sink.triangle(p0, r0, r1, wall, light);
      sink.triangle(p0, r1, p1, wall, light);
    },
  });
}
