import { ancientFinishId, type AncientFinish, type GardenFinish } from "../layout/index.ts";

// Roof covers use the low tags in the red channel. Use the same exact, flat encoding for a painted face, and from
// STUCCO_OFFSET on for the stucco of an old house (engines/street/layout/surveyed-fronts.ts), by its number.
export const FINISH_OFFSET = 8, STUCCO_OFFSET = 128;
export function finishInk(red: number, finish?: AncientFinish | GardenFinish | number): number {
  if (finish === undefined) return red;
  return red + 2 * (typeof finish === "number" ? STUCCO_OFFSET + finish : FINISH_OFFSET + ancientFinishId[finish]);
}
