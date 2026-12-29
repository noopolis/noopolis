// A crowd that strolls (Rome in the Detailed look): more of its people walk in company, some stand still for a talk, and
// they spread over the whole walk instead of its middle strip. How much room a walk leaves on each side, up to the next
// wall or kerb, is worked out once for every few steps of it, some of them a frame.
import type { CrowdGroupBand, WalkPolyline } from "./street-crowd-index.ts";

export const STROLL_BANDS: readonly CrowdGroupBand[] = [
  { kind: "couple", weight: 0.16, minSize: 2, maxSize: 2 },
  { kind: "friends", weight: 0.18, minSize: 2, maxSize: 3 },
  { kind: "family", weight: 0.10, minSize: 3, maxSize: 3 },
];
/** How far past the middle strip of a walk strollers spread at most. */
export const STROLL_SPREAD = 0.6;
const NODE = 1.5, TRIES = 3, NODES_A_FRAME = 500;

/** Gives x, y, z, the heading and the way across at a distance along a walk. */
type Sample = (walk: WalkPolyline, flat: Float64Array, distance: number, dir: number, lateral: number) => Float64Array;

export class StrollRoom {
  private readonly rooms = new WeakMap<WalkPolyline, Float32Array>();
  private readonly blocked: (x: number, z: number) => boolean;
  private left = 0;
  constructor(blocked: (x: number, z: number) => boolean) { this.blocked = blocked; }

  /** A new frame may work out some more of the room. */
  begin(): void { this.left = NODES_A_FRAME; }

  /** Brings a place across a walk back to where there is room. Slides from step to step, so nobody jumps. */
  clamp(walk: WalkPolyline, flat: Float64Array, distance: number, lateral: number, sample: Sample): number {
    const beyond = Math.abs(lateral) - walk.halfWidth;
    if (beyond <= 0) return lateral;
    const side = lateral < 0 ? 0 : 1, at = distance / NODE, node = Math.floor(at), t = at - node;
    const room = this.room(walk, flat, node, side, sample) * (1 - t) + this.room(walk, flat, node + 1, side, sample) * t;
    return (side ? 1 : -1) * (walk.halfWidth + Math.min(beyond, room));
  }

  private room(walk: WalkPolyline, flat: Float64Array, node: number, side: number, sample: Sample): number {
    let rooms = this.rooms.get(walk);
    if (!rooms) this.rooms.set(walk, rooms = new Float32Array((Math.ceil(walk.length / NODE) + 2) * 2).fill(-1));
    const known = rooms[node * 2 + side]!;
    if (known >= 0) return known;
    if (this.left-- <= 0) return 0;
    const at = sample(walk, flat, Math.min(walk.length, node * NODE), 1, 0), sign = side ? 1 : -1;
    let free = 0;
    for (let k = 1; k <= TRIES; k++) {
      const out = sign * (walk.halfWidth + STROLL_SPREAD * k / TRIES);
      if (this.blocked(at[0]! + at[4]! * out, at[2]! + at[5]! * out)) break;
      free = STROLL_SPREAD * k / TRIES;
    }
    return rooms[node * 2 + side] = free;
  }
}
