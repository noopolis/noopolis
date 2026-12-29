// The eaves of a real roof (layout/city-map-roof-model.ts) along a building's open walls: where a pitched slope runs
// down to a level wall top with no neighbour against it, the slope carries on past the wall, ends in a fascia and hangs
// a gutter, with the soffit under it. Along a party wall, a gable or a flat roof's edge nothing is added.
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { planeLight } from "../layout/city-map-roof-draw.ts";
import { roofHeight, type RoofModel } from "../layout/city-map-roof-model.ts";
import type { WorkSteps } from "../../../core/index.ts";
import { inFootprint, type Point2 } from "../../../shared/layout/index.ts";
import type { RoofLay } from "../../../shared/three/index.ts";
import { rgb, type BackdropSink, type Point3, type Rgb } from "./city-backdrop-sink.ts";
import { coverOf, PITCHED, type RoofCovers } from "./city-roof-covers.ts";

// How far the eave reaches past the wall, the fascia's depth and the gutter's width (units).
export const EAVE = 0.13;
const FASCIA = 0.05, GUTTER = 0.05;
// An open stretch's end that no other open stretch shares ends against a neighbour's wall.
const keyOf = (q: Point2): string => `${q[0].toFixed(4)},${q[1].toFixed(4)}`;

// A wall top this level (units over its length) is an eave; a slope read this far inside it.
const LEVEL = 0.03, INSIDE = 0.12;
const TRIM = rgb("#2e2b29"), ZINC = rgb("#6c7276"), SOFFIT = rgb("#3a3532");

// A quad turned to face `normal` (culled from behind like every model face).
function facing(sink: BackdropSink, [a, b, c, d]: readonly Point3[], normal: Point3, color: Rgb, light: number, lay?: RoofLay): void {
  const ux = b![0] - a![0], uy = b![1] - a![1], uz = b![2] - a![2], vx = c![0] - a![0], vy = c![1] - a![1], vz = c![2] - a![2];
  const n = (uy * vz - uz * vy) * normal[0] + (uz * vx - ux * vz) * normal[1] + (ux * vy - uy * vx) * normal[2];
  if (n >= 0) sink.quad(a!, b!, c!, d!, color, light, lay);
  else sink.quad(d!, c!, b!, a!, color, light, lay);
}

/** The eaves over the open stretches (p to r, on the footprint's walls) of a building with a real roof. Where a stretch
 *  ends against a neighbour (no other open stretch goes on from it, or `touches` finds a neighbour's wall there), its
 *  eave draws back at 45 degrees, so it never reaches over the neighbour's ground. A step a stretch. */
export function* drawEavesInSteps(sink: BackdropSink, model: RoofModel, rings: readonly (readonly Point2[])[], open: readonly (readonly [Point2, Point2])[],
  covers: RoofCovers, touches: (q: Point2) => boolean = () => false): WorkSteps<void> {
  const ends = new Map<string, number>();
  for (const stretch of open) for (const q of stretch) ends.set(keyOf(q), (ends.get(keyOf(q)) ?? 0) + 1);
  const g = EAVE + GUTTER;
  for (const [p, r] of open) {
    yield;
    const dx = r[0] - p[0], dz = r[1] - p[1], length = Math.hypot(dx, dz);
    const back = (q: Point2): number => ends.get(keyOf(q))! > 1 && !touches(q) ? 0 : 1, backP = back(p), backR = back(r);
    if (length < 0.3 + g * (backP + backR)) continue;
    // Outward: away from the footprint.
    let ox = dz / length, oz = -dx / length;
    const mx = (p[0] + r[0]) / 2, mz = (p[1] + r[1]) / 2;
    if (inFootprint([mx + ox * 0.05, mz + oz * 0.05], rings)) [ox, oz] = [-ox, -oz];
    // Read a hair in from the corners, so a hip or a step at an end does not count.
    const nudge = Math.min(0.1, length / 4) / length;
    const at = (t: number, inward = 0): number => roofHeight(model, p[0] + dx * t - ox * inward, p[1] + dz * t - oz * inward);
    const h0 = at(nudge), h1 = at(1 - nudge), rise = (at(0.5, INSIDE) - at(0.5)) / INSIDE;
    if (Math.abs(h1 - h0) > LEVEL || rise < PITCHED) continue;
    const laid = coverOf(covers, rise), light = planeLight({ h: 0, x: 0, z: 0, gx: -ox * rise, gz: -oz * rise });
    const y = GROUND_Y + (h0 + h1) / 2, drop = rise * EAVE, low = y - drop, under = low - FASCIA;
    // An eave too near the ground (a lean-to's foot, a shed) hangs no gutter.
    if (under < GROUND_Y + 0.25) continue;
    const out = (q: Point2, k: number, height: number): Point3 => {
      const along = (q === p ? backP : -backR) * k / length;
      return [q[0] + ox * k + dx * along, height, q[1] + oz * k + dz * along];
    };
    const up: Point3 = [-ox * rise, 1, -oz * rise], side: Point3 = [ox, 0, oz];
    facing(sink, [out(p, 0, y), out(r, 0, y), out(r, EAVE, low), out(p, EAVE, low)], up, laid.color, light, { cover: laid.cover, gx: -ox * rise, gz: -oz * rise });
    facing(sink, [out(p, EAVE, low), out(r, EAVE, low), out(r, EAVE, under), out(p, EAVE, under)], side, TRIM, 0.85);
    facing(sink, [out(p, 0, under), out(r, 0, under), out(r, EAVE, under), out(p, EAVE, under)], [0, -1, 0], SOFFIT, 0.7);
    const top = low + 0.01, bottom = under - 0.02;
    facing(sink, [out(p, g, top), out(r, g, top), out(r, g, bottom), out(p, g, bottom)], side, ZINC, 0.9);
    facing(sink, [out(p, EAVE, bottom), out(r, EAVE, bottom), out(r, g, bottom), out(p, g, bottom)], [0, -1, 0], ZINC, 0.7);
  }
}
