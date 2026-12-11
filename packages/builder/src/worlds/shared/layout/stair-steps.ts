// How a walker climbs a flight: the points it climbs through and the height of each tread it stands on. Kept apart
// from the stairwell's drawing, which the walk does not need.
import type { Point3 } from "../../core/index.ts";

/** A point a walker climbs through and the height of the risers on the way to it. */
export interface StairStep { at: Point3; riser: number }

/** How many risers up a walker stands `q` treads along a flight: whole treads at their middles, a smooth step over
 * each riser in between (`blend` of a tread). */
export function stepped(q: number, blend = .3): number {
  const passed = Math.floor(q - .5 + blend / 2);
  return passed + Math.min(1, Math.max(0, (q - passed - .5 + blend / 2) / blend));
}
