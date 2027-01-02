// The fingers of the two bodies at home, each bent about its own joints: one number closes the whole hand round a handle,
// a grip gives every finger its own bend and puts the thumb where it works.
import { Quaternion, Vector3 } from "three";
import type { Triple } from "../layout/index.ts";

/** Radians: how far the first and the second joint of each finger bend, from the index to the little one; the last joint
 *  follows. The thumb turns at its root about three axes (left hand, body at rest) and bends at its two joints. */
export type JointTurns = readonly (readonly [number, number, number, number])[];
export interface Grip { fingers: readonly (readonly [number, number])[]; thumb: { root: Triple; bend: readonly [number, number] } }

/** What a hand holds at home. */
export type HandProp = "book" | "phone" | "controller" | "laptop" | "lamp" | "fork" | "cup";

// In metres, +x towards the right hand, +z forward. The same transform places
// the prop and both hand contacts, including the small movements in the wrists.
export type PhoneHold = "reading" | "calling" | "texting";
export interface PropFrame {
  x: number; y: number; z: number; tilt: number; width: number; lift: number; reach: number;
  /** Turned to the left hand, and its left side down. */
  yaw?: number; roll?: number;
  bookGrip?: readonly [number, number];
  bite?: number;
  hold?: PhoneHold;
  /** How a palm lies on the thing, in its own frame (inward, off its face, along it): where the fingers point, where the
   *  palm looks, how the fingers close. */
  grasp?: { fingers: Triple; palm: Triple; close: number | Grip };
}

// From the wrist to the joints at rest, left hand, millimetres: root, middle, last, tip. Index to little finger, then the thumb.
const tall = [
  [[68, -49, 60], [81, -73, 84], [85, -91, 99], [89, -104, 110]], [[78, -62, 49], [94, -91, 73], [98, -113, 90], [99, -127, 100]],
  [[84, -70, 30], [97, -97, 50], [99, -117, 65], [101, -128, 75]], [[86, -79, 8], [88, -103, 25], [88, -112, 31], [90, -128, 43]],
  [[37, -24, 29], [28, -33, 46], [24, -50, 67], [21, -66, 88]],
] as const, small = [
  [[36, -52, 71], [47, -73, 87], [50, -90, 98], [53, -110, 111]], [[47, -64, 58], [59, -89, 73], [61, -111, 86], [60, -132, 97]],
  [[53, -69, 41], [60, -93, 50], [62, -111, 61], [62, -130, 73]], [[51, -75, 20], [52, -95, 27], [50, -108, 33], [51, -123, 42]],
  [[11, -14, 41], [2, -24, 58], [-5, -44, 78], [-11, -62, 97]],
] as const;
/** Where the palm looks at rest, left hand. */
export const PALM: Triple = [-.944, -.302, .132];
const at = ([x, y, z]: readonly number[], side: number): Vector3 => new Vector3(side * x!, y, z).divideScalar(1000);

/** `turn` and `wrist` place the hand; `put` writes one bone: its turn, its joint at rest and where that joint is now. */
export function closeHand(base: number, side: number, taller: boolean, grip: number | Grip, turn: Quaternion, wrist: Vector3, now: Vector3,
  put: (bone: number, turn: Quaternion, rest: Vector3, at: Vector3) => void, hold?: { fingers: JointTurns; weight: number }): void {
  const hand = taller ? tall : small, palm = new Vector3(side * PALM[0], PALM[1], PALM[2]);
  const bend = (axis: Vector3, angle: number): Quaternion => new Quaternion().setFromAxisAngle(axis, angle);
  const follow = (digit: number, turns?: readonly Quaternion[]): void => {
    const joints = hand[digit]!.map(p => at(p, side)), q = turn.clone(), place = joints[0]!.clone().applyQuaternion(turn).add(now);
    for (let link = 0; link < 3; link++) {
      const delta = turns?.[link];
      if (hold) {
        const local = new Quaternion().fromArray(hold.fingers[digit * 3 + link]!).normalize();
        q.multiply(delta ? delta.clone().slerp(local, hold.weight) : local);
      } else q.multiply(delta!);
      put(base + (digit < 4 ? 6 + digit * 4 : 21) + link, q.clone(), joints[link]!.clone().add(wrist), place);
      place.add(joints[link + 1]!.clone().sub(joints[link]!).applyQuaternion(q));
    }
  };
  if (hold?.weight === 1) {
    for (let digit = 0; digit < 5; digit++) follow(digit);
    return;
  }
  for (let digit = 0; digit < 4; digit++) {
    const [root, , , tip] = hand[digit]!, axis = at(tip, side).sub(at(root, side)).cross(palm).normalize();
    const [first, second] = typeof grip === "number" ? [.62 * grip, .79 * grip] : grip.fingers[digit]!;
    follow(digit, [bend(axis, first), bend(axis, second), bend(axis, typeof grip === "number" ? .79 * grip : .62 * second)]);
  }
  const [root, , , tip] = hand[4], way = at(tip, side).sub(at(root, side)).normalize(), across = at(hand[0][0], side).sub(at(tip, side));
  const axis = way.clone().cross(across.addScaledVector(way, -across.dot(way))).normalize(), none = new Quaternion();
  if (typeof grip === "number") follow(4, [bend(new Vector3(0, 1, 0), side * .53 * grip), none, none]);
  else {
    // A turn seen in a mirror keeps its part along the mirror's normal and changes the sign of the other two.
    const [x, y, z] = grip.thumb.root, v = new Vector3(x, side * y, side * z), angle = v.length();
    follow(4, [angle ? bend(v.divideScalar(angle), angle) : none, bend(axis, grip.thumb.bend[0]), bend(axis, grip.thumb.bend[1])]);
  }
}
