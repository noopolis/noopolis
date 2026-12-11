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
// walking); on the seat when there is no live body; nowhere when the body is somewhere else.
export function personTagAnchor(pose: TagPose | null | undefined, floor: TagFloor | null | undefined, seat: Point):
  { at: Point; onBody: boolean } | null {
  if (!pose || pose.offstage) return { at: seat, onBody: false };
  const here = floor && pose.inside?.id === floor.id && pose.inside.floor === floor.index ? pose.at : undefined;
  if (!here) return null;
  const [x = 0, y = 0, z = 0] = here, lift = pose.posture === "sleeping" ? .55 : 1.25;
  return { at: [x, y + lift * (pose.scale ?? 1), z], onBody: true };
}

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

// Where a person's tag may step aside to when its body's spot is taken, in tag widths: close beside or above it.
export const TAG_OFFSETS: readonly (readonly [number, number])[] = [
  [0, 0], [-0.65, 0], [0.65, 0], [0, -0.74], [0, 0.74], [-1, -0.6], [1, -0.6], [-1, 0.6], [1, 0.6], [0, -1.5], [0, 1.5],
];

// The offset a tag takes: the one it had last frame while that still fits, else the first free one; -1 for none.
export function pickTagOffset(last: number | undefined, fits: (dx: number, dy: number) => boolean): number {
  for (const index of [last ?? 0, ...TAG_OFFSETS.keys()]) {
    const [dx, dy] = TAG_OFFSETS[index] ?? [0, 0];
    if (fits(dx, dy)) return index;
  }
  return -1;
}
