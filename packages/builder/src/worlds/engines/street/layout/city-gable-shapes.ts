// The period gables of Dutch canal houses, for a building whose real roof (city-map-roof-model.ts, from the 3D BAG,
// so a Dutch building) turns a gable end to the street: the shape its front wall stands up to above the roof line, by
// the years each shape was built. Step gables (trapgevels) up to the 1660s, spout gables (tuitgevels) on the oldest
// houses and on warehouses (works), neck gables (halsgevels) from the 1640s and bell gables (klokgevels) from the 1660s, both
// until about 1790, when the straight cornice took over. Plain geometry in the wall's plane: u along the gable from
// one eave to the other, v up from the eave line. Units throughout.
import type { Point2 } from "./street-path-types.ts";

export type GableShape = "step" | "spout" | "neck" | "bell";

const PERIODS: readonly (readonly [GableShape, number, number])[] = [
  ["spout", 1550, 1700], ["step", 1580, 1666], ["neck", 1640, 1790], ["bell", 1660, 1790],
];

/** The gable a house built in `year` fronts with, picked among the shapes built then by its seed; none from the 1790s,
 *  for an unknown year (0, or the register's placeholder before 1550) and for a front too narrow or wide for one. */
export function gableShape(year: number, use: string, seed: number, width: number): GableShape | undefined {
  if (width < 1.2 || width > 5.5) return undefined;
  if (use === "works" && year >= 1550 && year < 1800) return "spout";
  const built = PERIODS.filter(([, from, to]) => year >= from && year < to).map(([shape]) => shape);
  return built.length ? built[seed % built.length] : undefined;
}

// How far each shape stands over the ridge (units), and the share of the width its top keeps.
const OVER: Record<GableShape, number> = { step: 0.3, spout: 0.25, neck: 0.4, bell: 0.35 };
const TOP: Record<GableShape, number> = { step: 0.3, spout: 0.2, neck: 0.34, bell: 0.3 };

/** The outline of a `shape` gable `width` wide whose roof rises `rise` from the eaves to the ridge at its middle: (u, v)
 *  points from one eave (u = 0, v = 0) to the other (u = width, v = 0), u never falling, a vertical edge as two points
 *  at the same u. */
export function gableOutline(shape: GableShape, width: number, rise: number): Point2[] {
  const half = width / 2, top = rise + OVER[shape], neck = width * TOP[shape] / 2;
  // The roof's slope over u, from the eave up to the ridge at the middle.
  const slope = (u: number): number => rise * Math.min(u, width - u) / half;
  const side: Point2[] = [[0, 0]];
  if (shape === "step") {
    const steps = width > 2.5 ? 3 : 2, run = (half - neck) / steps;
    for (let i = 0; i < steps; i++) {
      const v = slope((i + 1) * run) + 0.12;
      side.push([i * run, v], [(i + 1) * run, v]);
    }
    side.push([half - neck, top]);
  } else if (shape === "spout") {
    const shoulder = (half - neck) * 0.55;
    side.push([shoulder, slope(shoulder) + 0.06], [half - neck, top]);
  } else if (shape === "neck") {
    const shoulder = half - neck;
    side.push([shoulder * 0.5, slope(shoulder * 0.5) + 0.08], [shoulder, slope(shoulder) + 0.12], [shoulder, top - 0.12], [shoulder + 0.06, top]);
  } else {
    // A bell: hollow flanks out of the eaves, swelling to a rounded crown.
    for (let i = 1; i <= 6; i++) {
      const t = i / 6, s = t * t * (3 - 2 * t);
      side.push([(half - neck * 0.5) * t, top * Math.pow(s, 0.85)]);
    }
  }
  const mirrored = side.map(([u, v]): Point2 => [width - u, v]).reverse();
  return [...side, ...mirrored.filter(([u]) => u > side[side.length - 1]![0] + 1e-9)];
}

/** The parts of an outline that stand over a roof line, as quads in (u, v): each from the roof up to the outline over
 *  one stretch of u where both run straight, the roof given at increasing u as (u, v) points. */
export function overRoof(outline: readonly Point2[], roof: readonly Point2[]): [Point2, Point2, Point2, Point2][] {
  const at = (line: readonly Point2[], u: number, right: boolean): number => {
    for (let i = 0; i + 1 < line.length; i++) {
      const [u0, v0] = line[i]!, [u1, v1] = line[i + 1]!;
      if (u1 - u0 < 1e-9) continue;
      if (right ? u >= u0 && u < u1 : u > u0 && u <= u1) return v0 + (v1 - v0) * (u - u0) / (u1 - u0);
    }
    return line[right ? 0 : line.length - 1]![1];
  };
  const cuts = [...new Set([...outline, ...roof].map(([u]) => u))].sort((a, b) => a - b), out: [Point2, Point2, Point2, Point2][] = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const u0 = cuts[i]!, u1 = cuts[i + 1]!;
    if (u1 - u0 < 1e-6) continue;
    const top0 = at(outline, u0, true), top1 = at(outline, u1, false), low0 = at(roof, u0, true), low1 = at(roof, u1, false);
    const d0 = top0 - low0, d1 = top1 - low1;
    if (d0 <= 1e-4 && d1 <= 1e-4) continue;
    if (d0 > 1e-4 && d1 > 1e-4) out.push([[u0, low0], [u1, low1], [u1, top1], [u0, top0]]);
    else {
      // The outline crosses the roof: keep the part above it, a triangle (written as a quad with a repeated corner).
      const t = d0 / (d0 - d1), u = u0 + (u1 - u0) * t, v = low0 + (low1 - low0) * t;
      out.push(d0 > 0 ? [[u0, low0], [u, v], [u, v], [u0, top0]] : [[u, v], [u1, low1], [u1, top1], [u, v]]);
    }
  }
  return out;
}
