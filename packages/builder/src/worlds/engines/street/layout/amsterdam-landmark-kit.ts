// Amsterdam landmark kit: re-exports the city-neutral geometric primitives from city-landmark-kit.ts
// and adds Amsterdam-specific church clock faces and weather vanes (cockerel and cog ship).
import type { CitySolids, Material } from "../../../shared/layout/city-solids.ts";
import { facing, lathe } from "./city-landmark-kit.ts";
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
