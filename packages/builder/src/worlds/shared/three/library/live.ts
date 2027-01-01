// Room behind the motions of a file for poses that a scene makes itself (puppet.ts): each is written as one more frame,
// anew for every picture, and only those rows go to the card. All body sizes then show it as they show any motion.
import type { DataTexture } from "three";
import type { Shown } from "./figure.ts";
import { FRAMES_ACROSS, MOTION_WIDTH, type PeopleData } from "./pack.ts";
import { startOf, writeFrame } from "./puppet.ts";

const ROW = MOTION_WIDTH * 4;

/** The same people with room for so many poses at once. */
export function withLive(data: PeopleData, poses: number): PeopleData {
  const first = data.motion.length / ROW * FRAMES_ACROSS, rows = Math.ceil(poses / FRAMES_ACROSS), motion = new Int16Array(data.motion.length + rows * ROW);
  motion.set(data.motion);
  return { ...data, motion, live: [first, rows * FRAMES_ACROSS] };
}

export class LiveFrames {
  private used = 0; private held = false;
  private readonly data: PeopleData; private readonly texture: DataTexture;
  constructor(data: PeopleData, texture: DataTexture) { this.data = data; this.texture = texture; texture.onUpdate = () => { this.held = true; }; }

  /** After a graphics reset the card needs the whole once more. */
  restore(): void { this.held = false; this.texture.clearUpdateRanges(); }
  begin(): void { this.used = 0; }
  /** The pose as a frame, or undefined once the room is full. */
  add(pose: Float32Array): Shown | undefined {
    const [first, count] = this.data.live ?? [0, 0];
    if (this.used >= count) return undefined;
    const a = first + this.used++;
    writeFrame(this.data, a, pose);
    return { a, b: a, mix: 0, hand: undefined, back: undefined };
  }
  send(): void {
    if (!this.used) return;
    const first = this.data.live![0];
    // The card must have had the whole once before parts of it can change.
    if (this.held) for (let i = 0; i < this.used; i += FRAMES_ACROSS) this.texture.addUpdateRange(startOf(first + i), Math.min(FRAMES_ACROSS, this.used - i) * startOf(1));
    this.texture.needsUpdate = true;
  }
}
