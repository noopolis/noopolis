// Which way a camera at a place looks: the yaw of its picture, so the feed's right runs along the building's long side
// on the side its door is on, and the heading the lens points in the plan (for a map's direction cone). One reading of the
// place's real footprint and entrance, shared by the street view that draws the feed and the map that marks it.
import { placeBounds, type PlaceFrame } from "../../../shared/layout/index.ts";

export interface FrontageBuilding { x: number; z: number; shell: { width: number; depth: number }; frame?: PlaceFrame | undefined; entrance: readonly number[] }

/** The picture's yaw facing the entrance side, or undefined when the footprint and door do not say which side that is. */
export function frontageYaw(b: FrontageBuilding): number | undefined {
  const [l, r, n, f] = placeBounds(b), dx = (b.entrance[0] ?? 0) - (l + r) / 2, dz = (b.entrance[2] ?? 0) - (n + f) / 2;
  if (!b.frame) return Math.hypot(dx, dz) > 1 ? Math.atan2(dx, dz) : undefined;
  const yaw = -b.frame.yaw;
  return Math.sin(yaw) * dx + Math.cos(yaw) * dz < 0 ? yaw + Math.PI : yaw;
}

/** The plan heading (x, z) a lens at that yaw points along: from the street toward the building. */
export const lensHeading = (yaw: number): readonly [number, number] => [-Math.sin(yaw), -Math.cos(yaw)];
