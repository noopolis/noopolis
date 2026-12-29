// The bronze group over a gate on the short axis: a chariot with four horses abreast and its driver, looking to the square.
// Coins of Titus show one such group over the gate they picture, and a piece of a statue of a horse was dug up in the
// building; that the gates on both sides had one, and its size, is inferred.
import { ancientPaint, type CitySolids } from "../../../shared/layout/index.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { limb, loft, type StatueSink } from "./pompeii-statue-geometry.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

const BRONZE = ancientPaint("plaster", "#a87f45"), DARK = ancientPaint("plaster", "#8a6636");

/** Draws the group with its front along `front`; `y` is the height it stands on, in world units. Horses 2.1 m high at the back. */
export function drawChariot(m: CitySolids, [x, z]: Point2, y: number, [fx, fz]: Point2): void {
  const put = ([a, h, b]: readonly [number, number, number]): Point3 => [x + (fx * a - fz * b) / CITY_UNIT, y + h / CITY_UNIT, z + (fz * a + fx * b) / CITY_UNIT];
  const s: StatueSink = { face: (points, paint, light, shade) => { m.face(points.map(put), paint, light, shade); } };
  [-1.38, -.46, .46, 1.38].forEach((side, i) => { drawHorse(s, side, i); });
  // The car: a round front, open at the back, on two wheels.
  const rail = (k: number, r: number, h: number): [number, number, number] => { const t = -Math.PI / 2 + k * Math.PI / 6; return [-1.35 + Math.cos(t) * r, h, Math.sin(t) * r]; };
  for (let k = 0; k < 6; k++) for (const r of [.6, .54]) s.face([rail(k, r, .6), rail(k + 1, r, .6), rail(k + 1, r * 1.12, 1.55), rail(k, r * 1.12, 1.55)], BRONZE, .8 + .05 * k);
  s.face([...Array.from({ length: 7 }, (_, k) => rail(k, .6, .6)), [-1.8, .6, .6], [-1.8, .6, -.6]], DARK, .9);
  for (const side of [-.8, .8]) for (let k = 0; k < 10; k++) {
    const at = (j: number, r: number): [number, number, number] => [-1.4 + Math.cos(j * Math.PI / 5) * r, .58 + Math.sin(j * Math.PI / 5) * r, side];
    s.face([at(k, .58), at(k + 1, .58), at(k + 1, .46), at(k, .46)], BRONZE, .95);
    if (k % 2) s.face([at(k - .12, .5), at(k + .12, .5), at(k + .3, .06), at(k - .3, .06)], BRONZE, .85);
  }
  limb(s, [-.9, .75, 0], [1.1, 1.25, 0], .06, .05, DARK, 5);
  // The driver, with the reins in one hand and the other raised.
  loft(s, [[.6, .26, .3, -1.45], [1.5, .24, .27, -1.45], [2.1, .22, .3, -1.42], [2.5, .12, .2, -1.4]], BRONZE, 8);
  loft(s, [[2.5, .07, .07, -1.4], [2.62, .13, .12, -1.38], [2.8, .13, .12, -1.38], [2.92, .05, .05, -1.39]], BRONZE, 8);
  limb(s, [-1.4, 2.35, .28], [-.85, 2.05, .2], .08, .05, BRONZE, 5);
  limb(s, [-1.4, 2.35, -.28], [-1.05, 2.9, -.36], .08, .05, BRONZE, 5);
  for (const side of [-1.38, -.46, .46, 1.38]) limb(s, [-.85, 2.05, .2], [1.35, 2.2, side], .015, .015, DARK, 3);
}

function drawHorse(s: StatueSink, side: number, i: number): void {
  const at = (a: number, h: number, b = 0): [number, number, number] => [a, h, side + b], outer = Math.sign(side) * (Math.abs(side) > 1 ? .16 : .04);
  limb(s, at(-.35, 1.42), at(.85, 1.48), .34, .31, BRONZE, 8);
  limb(s, at(.8, 1.5), at(1.22, 2.18, outer), .25, .15, BRONZE, 7);
  limb(s, at(1.18, 2.2, outer), at(1.62, 1.88, outer * 1.5), .15, .08, BRONZE, 6);
  for (const ear of [-.06, .06]) limb(s, at(1.16, 2.28, outer + ear), at(1.13, 2.44, outer + ear), .035, .01, BRONZE, 3);
  s.face([at(.72, 1.86, .02), at(1.02, 2.4, outer), at(1.18, 2.36, outer), at(.9, 1.8, .02)], DARK, .9);
  // One foreleg is raised, another on every second horse.
  for (const [a, b, up] of [[.72, .15, i % 2 === 0], [.72, -.15, i % 2 === 1], [-.45, .16, false], [-.45, -.16, false]] as const) {
    const knee = at(a + (up ? .38 : a > 0 ? .04 : -.1), up ? 1.02 : .72, b);
    limb(s, at(a, 1.32, b), knee, .14, .08, BRONZE, 5);
    limb(s, knee, at(a + (up ? .22 : a > 0 ? .02 : .02), up ? .56 : .02, b), .07, .07, BRONZE, 5);
  }
  limb(s, at(-.66, 1.55), at(-.95, .75), .09, .04, DARK, 4);
}
