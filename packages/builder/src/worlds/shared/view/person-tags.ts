import type { Point } from "../layout/index.ts";

// A live body as a name tag reads it.
export interface TagPose {
  posture?: string | undefined;
  inside?: { id: string; floor: number } | undefined;
  at?: Point | undefined;
  scale?: number | undefined;
  offstage?: boolean | undefined;
}
export interface TagFloor { id: string; index: number }

// Where a person's tag goes: over the live body when it stands on this floor, wherever it is (at the table, in bed,
// walking); on the seat when there is no live body; nowhere when the body is somewhere else. `crown` is the top of
// the head as drawn this frame (three/body-crown.ts), which the tag stands on whenever the body is drawn.
export function personTagAnchor(pose: TagPose | null | undefined, floor: TagFloor | null | undefined, seat: Point,
  crown?: Point): { at: Point; onBody: boolean } | null {
  if (!pose || pose.offstage) return { at: crown ?? seat, onBody: false };
  const here = floor && pose.inside?.id === floor.id && pose.inside.floor === floor.index ? pose.at : undefined;
  if (!here) return null;
  if (crown) return { at: crown, onBody: true };
  const [x = 0, y = 0, z = 0] = here, lift = pose.posture === "sleeping" ? .55 : 1.25;
  return { at: [x, y + lift * (pose.scale ?? 1), z], onBody: true };
}

// Screen pixels between the top of a head and the bottom of its name, at every zoom.
export const HEAD_GAP_PX = 6;

// Whether a tag stands over the person at their own seat (or on the seat, with no live body): only then does it say
// what they do there.
export function atSeat(tag: { at: Point; onBody: boolean } | null | undefined, seat: Point): boolean {
  if (!tag) return false;
  return !tag.onBody || Math.hypot((tag.at[0] ?? 0) - (seat[0] ?? 0), (tag.at[2] ?? 0) - (seat[2] ?? 0)) < SEAT_REACH;
}
const SEAT_REACH = 0.6;

// People's tags claim their spots in a fixed order (the chosen one first, then by id), so two tags near each other
// never trade places as the camera or the bodies move.
export function tagOrder(a: { priority: number; id?: string | undefined }, b: { priority: number; id?: string | undefined }): number {
  return b.priority - a.priority || (a.id ?? "").localeCompare(b.id ?? "");
}

// How far a person's tag may rise when its spot over the head is taken, in tag heights: straight up, so it always
// stays centred over its own head.
export const TAG_RISES: readonly number[] = [0, 1.1, 2.2];

// The rise a tag takes: the lowest that fits, so it drops back onto its head as soon as the spot is free; -1 for none.
// Tags claim their spots in a fixed order (tagOrder), so two close tags never trade rises.
export function pickTagRise(fits: (rise: number) => boolean): number {
  return TAG_RISES.findIndex((rise) => fits(rise));
}
