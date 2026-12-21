// The direction a camera's lens really points, as a plan heading: the one answer for the feed (which stands there) and the
// map (which draws a cone along it). Overhead feeds face the entrance side; an eye-level desk feed faces its front desk and
// plant when the ground floor has them, and otherwise falls back to the overhead frontage.
import { floorInWorld, type CutawayPlace } from "../../../shared/layout/index.ts";
import { deskAim } from "./street-eye-pose.ts";
import { frontageYaw, lensHeading, type FrontageBuilding } from "./place-frontage.ts";

export type LensView = "overhead" | "desk";

/** The yaw the camera at `building` looks along and whether it is the eye-level desk view; undefined when the footprint says nothing. */
export function lensYaw(building: FrontageBuilding & CutawayPlace, view: LensView, scale: number): { yaw: number; desk: boolean } | undefined {
  if (view === "desk") {
    const aim = deskAim(floorInWorld(building, 0).fixtures ?? [], scale);
    if (aim) return { yaw: aim.yaw, desk: true };
  }
  const yaw = frontageYaw(building);
  return yaw === undefined ? undefined : { yaw, desk: false };
}

/** The plan unit vector of that lens. */
export const lensVector = (building: FrontageBuilding & CutawayPlace, view: LensView, scale: number): readonly [number, number] | undefined => {
  const lens = lensYaw(building, view, scale);
  return lens && lensHeading(lens.yaw);
};
