// The leaves of a window someone opens to lean out of (street-applause.ts): two casements hinged at the jambs that swing
// out against the wall, or on a block's window a sliding sash that runs behind its fixed half. Looks only.
import type { Point2 } from "../../../shared/layout/index.ts";
import { windowLeafModel } from "../../../shared/three/index.ts";
import type { StreetPose } from "../three/street-movement.ts";

/** A window: its middle on the wall at the floor below it (`wall`), facing `out`, its pane from `lo` to `hi` above that
 * floor and `half` wide each side; whether its sash slides, and the map building it is drawn in, if any. */
export interface OpenedWindow { wall: readonly [number, number, number]; out: Point2; half: number; lo: number; hi: number; slide: boolean; building?: number | undefined }

// How far a casement swings out (radians), how far in front of the wall it hangs, and how far behind it a sash runs.
const SWING = 2.2, OFF = .012, BEHIND = .035;

/** The leaves of window `w` drawn `open` of the way open (0 shut, 1 wide), as parked props named after `id`. */
export function windowLeaves(id: string, w: OpenedWindow, open: number): StreetPose[] {
  const { model, high } = windowLeafModel(w.half, w.hi - w.lo), [ox, oz] = w.out, u: Point2 = [-oz, ox];
  const y = w.wall[1] + (w.lo + w.hi - high) / 2;
  const leaf = (key: string, along: number, ahead: number, heading: number): StreetPose => ({ id: `window.${id}.${key}`,
    at: [w.wall[0] + u[0] * along + ox * ahead, y, w.wall[2] + u[1] * along + oz * ahead], heading, mode: "cart", vehicleModel: model,
    parked: true, moving: false, offstage: false, posture: "standing", scale: w.half, windowLit: true,
    ...(w.building !== undefined && { standsOn: w.building }) });
  const along = Math.atan2(u[1], u[0]);
  if (w.slide) return [leaf("fixed", -w.half, OFF, along), leaf("sash", -open * w.half * .92, OFF - BEHIND, along)];
  const a = open * SWING;
  return [
    leaf("left", -w.half, OFF, Math.atan2(u[1] * Math.cos(a) + oz * Math.sin(a), u[0] * Math.cos(a) + ox * Math.sin(a))),
    leaf("right", w.half, OFF, Math.atan2(-u[1] * Math.cos(a) + oz * Math.sin(a), -u[0] * Math.cos(a) + ox * Math.sin(a))),
  ];
}
