// Amsterdam landmark kit: re-exports the city-neutral geometric primitives from city-landmark-kit.ts
// and adds Amsterdam-specific church clock faces and weather vanes (cockerel and cog ship).
import type { CitySolids, Material } from "../../../shared/layout/index.ts";
import { band, facing, lathe, onEdge, opening, pilaster, type Edge, type Head } from "./city-landmark-kit.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

export {
  band, cap, centreOf, colonnade, edgesOf, facing, hipRoof, lathe, onEdge, opening, pilaster, polygon, prism, pyramid,
  ridgeRoof, walls, type Edge, type Head, type Opening,
} from "./city-landmark-kit.ts";

const TAU = Math.PI * 2;

/** A clock face on a wall facing along `n`, centred at (x, y, z). */
export function clock(m: CitySolids, x: number, y: number, z: number, n: Point2, r: number, dial: Material, hands: Material): void {
  const s: Point2 = [-n[1], n[0]], at = (a: number, b: number, out: number): Point3 => [x + s[0] * a + n[0] * out, y + b, z + s[1] * a + n[1] * out];
  m.face(Array.from({ length: 16 }, (_, i) => at(r * Math.cos(i * TAU / 16), r * Math.sin(i * TAU / 16), .02)), dial, facing(n) + .1);
  const w = r * .09;
  m.face([at(-w, -w, .04), at(w, -w, .04), at(w, r * .72, .04), at(-w, r * .72, .04)], hands);
  m.face([at(-w, -w, .045), at(r * .5, -w, .045), at(r * .5, w, .045), at(-w, w, .045)], hands);
}

/** A weather vane on a rod: the rod from y up `h`, an orb, and a flat silhouette across the top (a cockerel or a
 *  ship), as convex pieces of [along, up] pairs. */
export function vane(m: CitySolids, x: number, y: number, z: number, h: number, metal: Material, shape: Silhouette, yaw = 0): void {
  m.box(x, y, z, .05, h, .05, metal);
  lathe(m, x, z, [[0, y + h * .45], [.12, y + h * .5], [0, y + h * .56]], 6, metal);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  for (const piece of shape) m.face(piece.map(([a, b]): Point3 => [x + c * a, y + h + b, z + s * a]), metal);
}

export type Silhouette = readonly (readonly [number, number][])[];
/** A cockerel and a cog ship, as vane silhouettes about the rod's top. */
export const COCKEREL: Silhouette = [[[-.3, 0], [.25, 0], [.3, .2], [.05, .25], [-.25, .15]], [[.05, .2], [.3, .2], [.25, .42], [.12, .4]],
  [[-.25, .12], [-.12, .2], [-.32, .45]]];
export const COG: Silhouette = [[[-.45, .1], [.45, .1], [.32, -.12], [-.32, -.12]], [[-.04, .1], [.04, .1], [.04, .8], [-.04, .8]],
  [[-.06, .25], [-.06, .7], [-.36, .3]], [[.06, .25], [.06, .7], [.34, .3]]];

/** A stepped buttress against a wall at `at` along it: deep and wide below, set back above, each step capped in stone. */
export function buttress(m: CitySolids, e: Edge, at: number, from: number, to: number, brick: Material, stone: Material, size = .34): void {
  const step = from + (to - from) * .55;
  pilaster(m, e, at, from, step - from, size * 1.15, size * 1.3, brick);
  band(m, e, step - .1, .1, size * 1.3 + .04, stone, at - size * .62, at + size * .62);
  pilaster(m, e, at, step, to - step - .15, size, size * .8, brick);
  band(m, e, to - .18, .18, size * .8 + .04, stone, at - size * .55, at + size * .55);
}

/** A doorway: stone jambs, a lintel and a head over the door leaves. */
export function portal(m: CitySolids, e: Edge, at: number, y: number, width: number, height: number, stone: Material, door: Material,
  head: Head = "round"): void {
  for (const side of [-1, 1]) pilaster(m, e, at + side * (width / 2 + .12), y, height * .72, .22, .16, stone);
  band(m, e, y + height + .02, .16, .16, stone, at - width / 2 - .3, at + width / 2 + .3);
  opening(m, e, { at, y, width, height, head, glass: door, frame: stone, mullions: 1 });
}

/** A gabled dormer on a roof sloping up from the wall `e` at `eave`, `slope` up per unit in, its window facing out. */
export function dormer(m: CitySolids, e: Edge, at: number, eave: number, slope: number, width: number, height: number,
  wall: Material, roof: Material, glass: Material, frame: Material): void {
  const inset = .25, y0 = eave + inset * slope, back = height / slope, peak = width * .45, light = facing(e.n);
  const p = (s: number, y: number, depth: number): Point3 => { const [x, z] = onEdge(e, at + s, -(inset + depth)); return [x, y, z]; };
  const half = width / 2, top = y0 + height;
  m.face([p(-half, y0, 0), p(half, y0, 0), p(half, top, 0), p(0, top + peak, 0), p(-half, top, 0)], wall, light);
  for (const s of [-half, half]) m.face([p(s, y0, 0), p(s, top, 0), p(s, top, back)], wall, light * .85);
  m.face([p(-half - .06, top - .04, -.06), p(0, top + peak, -.06), p(0, top + peak, back + peak / slope), p(-half - .06, top - .04, back)], roof, .9);
  m.face([p(0, top + peak, -.06), p(half + .06, top - .04, -.06), p(half + .06, top - .04, back), p(0, top + peak, back + peak / slope)], roof, .95);
  const [ax, az] = onEdge(e, at - half * .6, -inset + .01), [bx, bz] = onEdge(e, at + half * .6, -inset + .01);
  const front: Edge = { a: [ax, az], b: [bx, bz], length: width * .6, u: e.u, n: e.n };
  opening(m, front, { at: width * .3, y: y0 + height * .15, width: width * .6, height: height * .75, head: "round", glass, frame, mullions: 1 });
}
