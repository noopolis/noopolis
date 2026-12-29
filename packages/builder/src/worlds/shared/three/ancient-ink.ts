import { ancientFinishId, type AncientFinish, type GardenFinish } from "../layout/index.ts";

// Roof covers use the low tags in the red channel. Use the same exact, flat encoding for a painted face.
export const FINISH_OFFSET = 8;
export function finishInk(red: number, finish?: AncientFinish | GardenFinish): number {
  return finish ? red + 2 * (FINISH_OFFSET + ancientFinishId[finish]) : red;
}
