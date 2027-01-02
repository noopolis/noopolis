// The arm, the chest and the head of a gesture (mind-gestures.ts) over any pose at rest. The ways of the hand and the
// elbow to a sip and to a thing held out were measured on recorded motion (Microsoft Rocketbox, MIT), from the shoulder
// and in lengths of the arm, so they fit every body. Looks only.
import { bone, type Mat3, type RestSkeleton, type Triple } from "./body-skeleton.ts";
import { apply, chestFrame, euler, mul, solvePose, type BodyPose } from "./body-pose.ts";
import { isAside } from "./asides.ts";
import { MEET, type Gesture } from "./mind-gestures.ts";
import type { Prop } from "./rest-poses.ts";

type Vec3 = Triple;
/** Seen from the body: which way the other person is, as a yaw, and where the two hands meet, ahead and to the right. */
export interface PosedGesture extends Gesture { yaw?: number | undefined; meet?: readonly [number, number] | undefined }
/** The hand that gives or takes: the left one only for somebody who is at that side. */
const sideOf = ({ act, yaw = 0 }: PosedGesture): 0 | 1 => (act === "give" || act === "take") && yaw > .35 ? 0 : 1;

// The right hand ahead, up and to the right of its shoulder, then its elbow.
type Sample = readonly [number, number, number, number, number, number];
const SIP_STEP = .3, SIP: readonly Sample[] = [
  [.49, -.47, -.11, .07, -.49, .13], [.51, -.3, -.12, .13, -.48, .12], [.51, -.18, -.13, .2, -.45, .13], [.5, -.07, -.12, .28, -.4, .15],
  [.49, .04, -.11, .35, -.32, .18], [.46, .12, -.11, .4, -.24, .2], [.45, .16, -.11, .42, -.21, .2], [.46, .18, -.11, .43, -.19, .2],
  [.46, .18, -.11, .43, -.19, .2], [.43, .21, -.12, .45, -.15, .21], [.43, .22, -.12, .45, -.14, .21], [.43, .19, -.12, .43, -.16, .22],
  [.54, .07, -.12, .39, -.26, .21], [.61, -.14, -.11, .31, -.37, .19], [.59, -.4, -.11, .19, -.45, .16], [.48, -.6, -.1, .08, -.48, .15],
  [.39, -.69, -.1, .02, -.49, .15], [.34, -.71, -.11, -.01, -.49, .15], [.33, -.7, -.12, -.02, -.49, .15]];
// From hanging, out to the other hand at `MEET`, and back to the body with what was taken.
const TAKE_STEP = .15, TAKE: readonly Sample[] = [
  [.21, -.95, .03, 0, -.51, .01], [.22, -.94, .05, -.01, -.51, .02], [.27, -.88, .11, -.03, -.51, .02], [.41, -.72, .14, -.01, -.51, .03],
  [.63, -.51, .07, .14, -.49, .02], [.74, -.39, -.08, .26, -.44, -.02], [.71, -.38, -.09, .23, -.46, -.02], [.6, -.37, -.05, .14, -.49, .01],
  [.51, -.36, -.02, .05, -.51, .03], [.44, -.36, -.01, -.02, -.51, .05], [.4, -.38, 0, -.07, -.5, .06], [.37, -.39, .01, -.1, -.5, .07],
  [.35, -.4, 0, -.12, -.5, .06], [.34, -.4, -.01, -.13, -.49, .06], [.34, -.4, -.01, -.14, -.49, .06]];

const clamp = (v: number): number => Math.max(0, Math.min(1, v));
const ease = (v: number): number => { const k = clamp(v); return k * k * (3 - 2 * k); };
const mix = (a: readonly number[], b: readonly number[], k: number): Vec3 => [a[0]! + (b[0]! - a[0]!) * k, a[1]! + (b[1]! - a[1]!) * k, a[2]! + (b[2]! - a[2]!) * k];
// The hand and the elbow of a way at `t` seconds.
function along(way: readonly Sample[], step: number, t: number): { hand: Vec3; elbow: Vec3 } {
  const at = Math.max(0, Math.min(way.length - 1, t / step)), i = Math.min(way.length - 2, Math.floor(at)), a = way[i]!, b = way[i + 1]!, k = at - i;
  return { hand: mix(a, b, k), elbow: mix(a.slice(3), b.slice(3), k) };
}

// Where a thing held out is on that way: brought up from the body, held, and the empty arm sinking.
const giving = ({ t, gone = 0 }: Gesture): number => gone > 0 ? MEET * (1 - ease(gone)) : MEET + 1.35 * (1 - ease(t / 1.1));

// The wrist stays this far from where the hands meet: the fingers are there.
const FINGERS = .06;
// How far the back leans over to another hand at most.
const LEAN = .5;
// How much of its length an arm reaches out here.
const REACH = .9;
const before = (from: Vec3, to: Vec3): Vec3 => mix(to, from, FINGERS / Math.max(FINGERS, Math.hypot(to[0] - from[0], to[2] - from[2])));

/** Lays a gesture over a pose at rest, in place. */
export function gesturePose(out: BodyPose, rest: RestSkeleton, gesture: PosedGesture, mouth?: Vec3): void {
  const { act, t, gone = 0, yaw = 0 } = gesture;
  if (isAside(act)) return;
  if (act === "nod") {
    // Two small nods, the second smaller.
    out.head[0] -= (t < .8 ? .24 * Math.sin(Math.PI * t / .8) : .13 * Math.sin(Math.PI * (t - .8) / .8));
    return;
  }
  const on = act === "drink" ? ease(t / .5) * ease((6 - t) / .8) : act === "give" ? ease(t / .4) * ease((1 - gone) / .5) : ease(t / .35) * ease((2.6 - t) / .6);
  const facing = Math.max(-1.1, Math.min(1.1, yaw)) * on, side = sideOf(gesture), outward = side ? 1 : -1;
  // Somebody who reaches to the side turns the chest only a little: all of it would take that shoulder back.
  const chestTurn = gesture.meet ? .6 - .4 * Math.min(1, Math.abs(yaw)) : .6;
  // To somebody ahead the shoulder of that arm goes along.
  const forth = gesture.meet ? .35 * outward * Math.max(0, 1 - Math.abs(yaw)) * on : 0;
  out.chest = [out.chest[0], out.chest[1], out.chest[2] + facing * chestTurn + forth];
  out.head = [out.head[0] * (1 - .6 * on), out.head[1], out.head[2] * (1 - on) + facing * (1 - chestTurn) - forth];
  const j = rest.joints, pelvis = j[bone.chest]!, shoulder = j[bone.upperArm[side]!]!, elbow = j[bone.forearm[side]!]!, wrist = j[bone.hand[side]!]!;
  const span = (a: readonly number[], b: readonly number[]): number => Math.hypot(...a.map((v, i) => v - b[i]!));
  const arm = span(shoulder, elbow) + span(elbow, wrist), shoulderAt = (): Vec3 => chestFrame(rest, out)([shoulder[0] - pelvis[0], shoulder[1] - pelvis[1], shoulder[2] - pelvis[2]]);
  const way = act === "drink" ? along(SIP, SIP_STEP, t) : along(TAKE, TAKE_STEP, act === "give" ? giving(gesture) : t);
  for (const at of [way.hand, way.elbow]) at[2] *= outward;
  // At its farthest the hand is where the other one's hand is too; the back leans over for what the arm does not reach.
  const { meet } = gesture, far = meet ? on * ease((way.hand[0] - .4) / .34) : 0;
  let from = shoulderAt();
  if (meet && far > 0) {
    const short = Math.hypot(meet[0] - from[0], way.hand[1] * arm, meet[1] - from[2]) - FINGERS - REACH * arm;
    const over = far * Math.min(LEAN, Math.asin(clamp(short / (shoulder[1] - pelvis[1])))), bearing = -Math.atan2(meet[1], meet[0]) - out.pelvis[2] - out.chest[2];
    out.chest = [out.chest[0] - over * Math.cos(bearing), out.chest[1] - over * Math.sin(bearing), out.chest[2]];
    from = shoulderAt();
  }
  const turn = euler([0, 0, out.pelvis[2] + out.chest[2]]), put = (v: Vec3): Vec3 => apply(turn, [v[0] * arm, v[1] * arm, v[2] * arm]);
  const offset = put(way.hand), hand = out.hands[side];
  // Never lower than where the hand rests: a table or a lap may be under it.
  const free: Vec3 = [from[0] + offset[0], Math.max(hand.at[1], from[1] + offset[1]), from[2] + offset[2]];
  const goal = meet ? before(from, [meet[0], free[1], meet[1]]) : free, reached = mix(from, goal, Math.min(1, REACH * arm / span(goal, from)));
  const at = meet ? mix(free, reached, far) : free;
  const raised = act === "drink" ? clamp((way.hand[1] + .47) / .65) : 0;
  // The head comes a little to the cup, and the elbow stays down, as at a table.
  out.head[0] -= .1 * raised ** 3 * on;
  way.elbow[1] -= .5 * raised ** 3;
  out.hands[side] = { ...hand, at: mix(hand.at, at, on), pole: mix(hand.pole, apply(turn, way.elbow), on) };
  if (act === "drink") toLips(out, rest, { ...cup, tilt: .05 + .37 * ease((raised - .6) / .4) }, mouth, raised * on, on);
  // The thumb a little in, as a hand holds something out; the hand that hangs at rest has its fingers down.
  else out.hands[side].turn = mix(hand.turn ?? [0, 0, 0], rest.kind === "seated" ? [0, -.5 * outward, 0] : [0, 0, .5 * outward], on);
}

/** What goes from a hand to the lips: the point that meets them, from the wrist along the fingers, up to the thumb and
 * across; how far before them it stays; and how the fingers point then, yawed in to the left, the thing tipped back. */
interface ToLips { tip: Vec3; ahead: number; yaw: number; tilt: number }
const cup: ToLips = { tip: [.056, .014, -.033], ahead: .022, yaw: .6, tilt: 0 };
const fork: ToLips = { tip: [.15, -.013, 0], ahead: .004, yaw: 1.7, tilt: .1 };
// The lips of the look's own body, from its head joint.
const LIPS: Vec3 = [.08, 0, 0];

// Where something `ahead` of the lips is; `mouth` is where the drawn lips are from the head joint, if an authored character is drawn.
function atLips(out: BodyPose, rest: RestSkeleton, mouth: Vec3 = LIPS, ahead: number): Vec3 {
  const head = solvePose(rest, out), meet = apply(head.turn[bone.head]!, [mouth[0] + ahead, mouth[1], mouth[2]]);
  return head.at[bone.head]!.map((v, i) => v + meet[i]!) as Vec3;
}
// Brings the right hand `k` of the way to where the `tip` of what it holds is at `to`, `level` of the way turned by `tilt` and `yaw`,
// the fingers pointing up by `lift`.
function bring(out: BodyPose, rest: RestSkeleton, tip: Vec3, to: Vec3, tilt: number, yaw: number, k: number, level: number, lift = 0): void {
  const hand = out.hands[1], seated = rest.kind === "seated", held: Vec3 = seated ? tip : [tip[1], -tip[0], tip[2]];
  const goal = mul(euler([0, 0, out.pelvis[2] + out.chest[2]]), mul(euler([tilt, 0, 0]), euler([(seated ? 0 : Math.PI / 2) + lift, 0, yaw])));
  const from = apply(goal, held), moved = mix(hand.at, [to[0] - from[0], to[1] - from[1], to[2] - from[2]], k);
  // A hand turns on the forearm it ends, which lies as it will with the wrist there.
  const forearm = solvePose(rest, { ...out, hands: [out.hands[0], { ...hand, at: moved }] }).turn[bone.forearm[1]!]!;
  out.hands[1] = { ...hand, at: moved, turn: mix(hand.turn ?? [0, 0, 0], angles(mul(transposed(forearm), goal)), level) };
}

/** Moves the right hand `k` of the way to where what it holds meets the lips, held level in the hand `level` of the way, in place. */
export function toLips(out: BodyPose, rest: RestSkeleton, { tip, ahead, yaw, tilt }: ToLips, mouth: Vec3 | undefined, k: number, level = k): void {
  if (level > 0) bring(out, rest, tip, atLips(out, rest, mouth, ahead), tilt, yaw + out.head[2], k, level);
}

/** Eats with the fork: its tip on the plate at `plate`, or `k` of the way from there to the lips, in place. */
export function forkWay(out: BodyPose, rest: RestSkeleton, plate: Vec3, mouth: Vec3 | undefined, k: number): void {
  const food: Vec3 = [plate[0] - .03, plate[1] + .022, plate[2] + .03];
  bring(out, rest, fork.tip, mix(food, atLips(out, rest, mouth, fork.ahead), k), -.5 + (fork.tilt + .5) * k, .5 + (fork.yaw + out.head[2] - .5) * k, 1, 1, .7 * k);
}
const transposed = (m: Mat3): Mat3 => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
// The pitch, roll and yaw `euler` turns into `m`.
const angles = (m: Mat3): Vec3 => [Math.asin(Math.max(-1, Math.min(1, m[3]))), Math.atan2(-m[5], m[4]), Math.atan2(-m[6], m[0])];

/** What the hands hold during a gesture: the cup at a sip, a thing that changes hands; whatever that hand held waits. */
export function gestureProps(held: readonly Prop[], gesture: PosedGesture): readonly Prop[] {
  const { act, t, gone } = gesture, right = sideOf(gesture) === 1, thing = right ? "thing" : "thing-left";
  const now: Prop | undefined = act === "drink" ? held.includes("flask") ? "flask" : "cup" : act === "give" ? gone ? undefined : thing : act === "take" && t > MEET ? thing : undefined;
  return act === "nod" || isAside(act) ? held : [...held.filter((prop) => !(right ? RIGHT : BOTH).has(prop)), ...(now ? [now] : [])];
}
const BOTH = new Set<Prop>(["book", "controller", "dish"]);
const RIGHT = new Set<Prop>(["phone", "fork", "spoon", "book", "meme", "dish", "controller", "cup", "flask"]);
