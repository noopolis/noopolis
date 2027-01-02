// How far each hand of a person's authored character was last drawn from the hand of the look's own skeleton, in that
// skeleton's frame: characters have arms of their own, and at full reach a shorter one ends before the look's. What
// a hand holds is drawn in the hand that is seen. Looks only.
import { bone, skinPoint, type RestSkeleton, type Triple } from "./body-skeleton.ts";

/** Where the look's own wrist was, and the way from there to the drawn one. */
export interface DrawnHand { look: Triple; off: Triple }
type Hands = readonly (DrawnHand | undefined)[];
const hands = new Map<string, Hands>();
// A wrist that is farther than this from where it was noted does something else now.
const SAME = .06;
/** The left and the right hand, each only while it holds something. */
export const noteDrawnHands = (id: string, drawn: Hands | undefined): void => void (drawn ? hands.set(id, drawn) : hands.delete(id));

/** The bone matrices for a thing that rides on bone `on`: moved into the drawn hand if it is held, else the same ones. */
export function inDrawnHand(id: string, pose: Float32Array, on: number | undefined, rest: RestSkeleton): Float32Array {
  const side = bone.hand.indexOf(on!), drawn = side < 0 ? undefined : hands.get(id)?.[side];
  if (!drawn || Math.hypot(...drawn.off) < 1e-4) return pose;
  const now = skinPoint(rest.joints[on!]!, on!, on!, pose);
  if (Math.hypot(...now.map((v, k) => v - drawn.look[k]!)) > SAME) return pose;
  const out = pose.slice();
  for (const k of [0, 1, 2] as const) out[on! * 12 + k * 4 + 3]! += drawn.off[k];
  return out;
}
