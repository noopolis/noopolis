// How he puts the game down to lean back and laugh at her phone, and takes it up again. Both hands lower the controller
// onto his thighs, ahead of where the empty hands lie; the hand on the side of the other one lets go, then the other, and
// they slide back along the thighs as he leans back. There it stays until he goes on. Everything hangs on one number,
// `away`: 0 both hands on it, 1 laid down and both hands empty. The way back is the same way backwards, so any moment has
// one pose, wherever the clock comes from.
import { Vector3 } from "three";
import type { Triple } from "../layout/index.ts";
import type { Grip, PropFrame } from "./flat-fingers.ts";

/** From standing still to standing still, without a jerk at either end; exactly 0 and 1 outside. */
const ease = (from: number, to: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - from) / (to - from)));
  return t * t * t * (t * (6 * t - 15) + 10);
};
/** Exactly the one or the other at both ends. */
export const mix = (a: number, b: number, k: number): number => a * (1 - k) + b * k;
export const mixed = (a: Triple, b: Triple, k: number): Triple => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];

/** The parts of the way: the controller, and his hips and legs with it, so that his thighs are still when it lands; the two
 *  hands, that on the side of the other one first; his back and head. */
export const awayOf = (away: number): { readonly thing: number; readonly inner: number; readonly outer: number; readonly body: number } =>
  ({ thing: ease(.04, .48, away), inner: ease(.42, .76, away), outer: ease(.5, .86, away), body: ease(.38, .94, away) });
/** How far toward the knee, and lower, an empty hand lies while he still leans forward: up, ahead. */
export const FORWARD = [-.02, .17] as const;
/** Where the elbows point as he lowers it, so that the forearms clear the thighs: out, up, ahead. */
export const RAISED: Triple = [.94, -.29, -.475];

/** As the controller comes down the hands roll from underneath the handles to their tops.
 *  The right handle lands lower, so its palm comes forward while the left one draws back. */
export function overHandle(side: 1 | -1, down: number): Vector3 {
  const [out, up, ahead] = side > 0
    ? mixed([.0646, .0753, -.0059], [.0134, .0205, -.0224], down)
    : mixed([.0108, .0359, -.0139], [.0211, .028, .015], down);
  // As the last two fingers clear the underside, draw the palms in to keep contact.
  const roll = ease(.6, .74, down) * (1 - ease(.74, .87, down));
  const inward = side > 0 ? .004 : .003, lower = side > 0 ? .009 : .002;
  const wrist = new Vector3(side * (out - inward * roll), up - lower * roll, ahead);
  // The left palm slides back along the grip as the controller rolls onto the lap.
  if (side > 0) wrist.addScaledVector(new Vector3(.011, -.004, -.024), Math.sin(Math.PI * down));
  return wrist;
}

const mixGrip = (a: Grip, b: Grip, k: number): Grip => ({
  fingers: a.fingers.map(([first, second], i) => [mix(first, b.fingers[i]![0], k), mix(second, b.fingers[i]![1], k)] as const),
  thumb: { root: mixed(a.thumb.root, b.thumb.root, k), bend: [mix(a.thumb.bend[0], b.thumb.bend[0], k), mix(a.thumb.bend[1], b.thumb.bend[1], k)] },
});
/** The fingers as the controller lands: two stay on it, the outer two open, so that they are not between it and the thigh. */
const LOOSE: Grip = { fingers: [[.05, .84], [.32, .58], [-.1, .1], [-.15, .1]], thumb: { root: [.09, -.75, -.25], bend: [.14, .4] } };

/** Where the controller is on its way to his thighs. `inner`: the side of the other one (flat-sit.ts); `seat`: the height of the cushion. */
export function carried(held: PropFrame, inner: 1 | -1, seat: number, away: number): PropFrame {
  const k = awayOf(away).thing, { grasp } = held;
  return { ...held, x: mix(held.x, -.004 * inner, k), y: mix(held.y, seat + .163, k), z: mix(held.z, .41, k),
    tilt: mix(held.tilt, .5, k), yaw: mix(held.yaw ?? 0, 0, k), roll: mix(held.roll ?? 0, .18 * inner, k), width: mix(held.width, .055, k), lift: mix(held.lift, .024, k),
    // The palms turn down over it.
    ...(grasp && { grasp: { ...grasp, close: typeof grasp.close === "number" ? grasp.close : mixGrip(grasp.close, LOOSE, k), fingers: mixed(grasp.fingers, [-.15, .43, .98], k), palm: mixed(grasp.palm, [.25, -.97, .1], k) } }) };
}

export interface HandGoal { readonly wrist: Vector3; /** The way of the hand. */ readonly way: Vector3; readonly palm: Vector3; readonly close: Grip }
/** A hand between the thing it held and its place on the thigh: it opens first and goes over in a low arc. */
export const between = (from: HandGoal, to: HandGoal, k: number): HandGoal => ({ wrist: from.wrist.clone().lerp(to.wrist, k).add(new Vector3(0, .12 * k * (1 - k), 0)),
  way: from.way.clone().lerp(to.way, k).normalize(), palm: from.palm.clone().lerp(to.palm, k).normalize(), close: mixGrip(from.close, to.close, ease(0, .7, k)) });
