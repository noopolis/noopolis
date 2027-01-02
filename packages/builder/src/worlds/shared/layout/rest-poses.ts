// The held poses of a person at rest (body-acting.ts picks them over time): on a sofa, on a chair or at a table, in
// bed, and standing at a counter. Each is built on the model's rest skeleton (body-skeleton.ts) in its own frame, +X
// ahead and +Z to its right, and leaves its hands to contacts the acting resolves on the posed body (a thigh, a knee,
// the armrest, a partner's shoulder). Numbers are model units (a standing person is about 1.03 tall). Looks only.
import { bone, type RestSkeleton, type Triple } from "./body-skeleton.ts";
import { restPose, type BodyPose, type LimbGoal } from "./body-pose.ts";
import type { ActShift, HomeAct } from "./home-acts.ts";
import type { SeatSurfaces } from "./person-rig-targets.ts";

type Vec3 = Triple;

/** What a resting body rests on and who is beside it, in model units from the body's origin: `armrest` is the side
 * (sign of +Z) of a sofa's arm, `arm` how far across its inner face is and `armTop` how high it stands over the
 * cushion; `back` how far behind the backrest's face is and `backTop` how high its top is over the cushion; `mate` the side and distance of someone seated next to it. */
// "stand": on one's feet at a window or the sink, doing what `act` says (home-poses.ts).
export type RestKind = "sofa" | "chair" | "table" | "bed" | "stove" | "desk" | "stand" | "transit";
export interface RestPlace {
  kind: RestKind;
  act?: HomeAct | undefined;
  armrest?: -1 | 1 | undefined;
  arm?: number | undefined;
  armTop?: number | undefined;
  back?: number | undefined;
  backTop?: number | undefined;
  // How far ahead the seat's front edge is.
  front?: number | undefined;
  // A table's top over the seat, or a counter's over the floor.
  top?: number | undefined;
  // Seated: how far under the seat the floor lies.
  floor?: number | undefined;
  // Seated on a stone step: how far under the seat the tread for the feet lies.
  step?: number | undefined;
  mate?: { side: -1 | 1; gap: number } | undefined;
  // Still on the way to `act` from what the hands did before.
  shift?: ActShift | undefined;
  // How far ahead an open window's sill is, for someone standing at it to lean out over it.
  sill?: number | undefined;
  // On a chair: where the eyes go, as a turn to the left.
  look?: number | undefined;
}

/** Where a hand goes: a goal of its own, or a contact on the posed body: along a thigh (0 hip, 1 knee), or a point
 * held in the head's or chest's own frame (a hand under the cheek follows the head). */
export type HandGoal = LimbGoal | { thigh: 0 | 1; u: number; across?: number; lift?: number; turn?: Vec3 }
  | { on: "head" | "chest"; offset: Vec3; pole: Vec3; turn?: Vec3 };
export interface HeldPose extends Omit<BodyPose, "hands"> { hands: [HandGoal, HandGoal]; props?: readonly Prop[] }
/** Something a hand holds while the pose lasts. */
export type Prop = "phone" | "cup" | "laptop" | "spoon" | "fork" | "plate" | "pot" | "book" | "controller" | "meme" | "mixer" | "dish" | "saucepan" | "flask" | "thing" | "thing-left";

export type SofaKey = "settled" | "listen" | "back" | "slouch" | "armrest" | "cross" | "figure" | "tuck" | "curl" | "lie" | "phone";
export type PairKey = "lean" | "hold" | "feet" | "lap";
export type ChairKey = "settled" | "cross" | "elbows" | "back";
export type TransitKey = "settled" | "phone" | "window" | "folded";

const add = (a: readonly number[], x: number, y: number, z: number): Vec3 => [a[0]! + x, a[1]! + y, a[2]! + z];
const side = (i: number): -1 | 1 => i ? 1 : -1;
// A point in the body frame given as drawn at rest (hips at 0.42 on a seat, 0.45 standing), raised with the model.
const abs = (r: RestSkeleton, x: number, y: number, z: number): Vec3 => [x, y + r.joints[bone.pelvis]![1] - (r.kind === "seated" ? .42 : .45), z];
const down: Vec3 = [-.3, -1, 0];
// A sofa's measures in model units when its furniture gives none: the backrest's face behind the origin, its top over
// the cushion, the arm's inner face across and its top over the cushion.
export const sofaMeasures = { back: .24, backTop: .49, front: .23, arm: .49, armTop: .13 } as const;
const measuresOf = (place: RestPlace) => ({ back: place.back ?? sofaMeasures.back, backTop: place.backTop ?? sofaMeasures.backTop,
  arm: place.arm ?? sofaMeasures.arm, armTop: place.armTop ?? sofaMeasures.armTop });
// The cushion's top in the rest frame that `abs` takes.
const seatTop = (r: RestSkeleton): number => r.seat - r.joints[bone.pelvis]![1] + .42;

// The rest pose with hands on the thighs and both feet flat, a little apart.
function base(r: RestSkeleton): HeldPose {
  const p = restPose(r);
  return { ...p, hands: [{ thigh: 0, u: .55 }, { thigh: 1, u: .55 }] };
}
const ankle = (r: RestSkeleton, i: number): Vec3 => r.joints[bone.foot[i]!]!;
const soleBelowAnkle = .055;
const foot = (r: RestSkeleton, i: number, x: number, y: number, z: number, turn?: Vec3, pole: Vec3 = [1, .5, 0]): LimbGoal =>
  ({ at: add(ankle(r, i), x, y, z), pole, ...(turn && { turn }) });
const shoulder = (r: RestSkeleton, i: number): Vec3 => r.joints[bone.upperArm[i]!]!;
const hand = (r: RestSkeleton, i: number, x: number, y: number, z: number, pole: Vec3 = down, turn?: Vec3): LimbGoal =>
  ({ at: add(shoulder(r, i), x, y, z), pole, ...(turn && { turn }) });

/** A held pose on a sofa. `v` (0 to 1) picks the side and the small differences, so two people never mirror. */
export function sofaPose(key: SofaKey, r: RestSkeleton, place: RestPlace, v: number): HeldPose {
  const p = base(r), lead: 0 | 1 = v < .5 ? 0 : 1, other: 0 | 1 = lead ? 0 : 1, arm = place.armrest ?? (v < .5 ? -1 : 1), ai = arm < 0 ? 0 : 1;
  const k = (v * 7.3) % 1, size = measuresOf(place), top = seatTop(r);
  // Back in the cushions: the pelvis rolled back on its sit bones (which lifts the hip joints a little), the back
  // rounded over it and against the backrest (the acting slides the hips until it touches), the head level again.
  const settle = (recline: number, slide: number): void => {
    p.root = [slide - .1, -.006 + recline * .07, 0];
    p.pelvis = [recline * .85, 0, 0];
    p.chest = [recline * .15, 0, 0];
    p.head = [-recline * .85, 0, 0];
    p.lean = 1;
  };
  // Feet on the floor, ahead of the knees by `forward` wherever the hips now sit.
  const feet = (forward: number, spread: number): void => {
    const x = p.root[0] + .1;
    p.feet = [foot(r, 0, x + forward + .03 * k, 0, -spread, [0, 0, .12]), foot(r, 1, x + forward - .05 * k + .04, 0, spread, [0, 0, -.12])];
  };
  // The hand mesh is thumb-up at rest. Turn the palms down, with the wrists just behind the knees.
  const lap = (i: 0 | 1, u: number): HandGoal => ({ thigh: i, u, lift: .034, turn: [-.075, -side(i) * 1.36, -side(i) * .39] });
  switch (key) {
    case "settled": settle(.2, 0); feet(.03, .03); p.hands = [lap(0, .6 + .055 * k), lap(1, .65 - .06 * k)]; break;
    case "listen":
      settle(.2, .02); feet(.012, .012);
      p.chest = [-.02, 0, arm * .1];
      p.head = [-.05, 0, arm * .15];
      p.hands = [lap(0, .76 + .05 * k), lap(1, .79 - .06 * k)];
      break;
    case "back":
      settle(.32, .02); feet(.07, .06);
      p.hands = [lap(0, .6), lap(1, .6)];
      // One hand on the belly.
      p.hands[lead] = { on: "chest", offset: [.12, -.06, side(lead) * .01], pole: [-.2, -1, side(lead) * .6], turn: [-.3, 0, -side(lead) * .6] };
      break;
    case "slouch":
      settle(.5, .1); p.root = [.02, .012, 0];
      // Legs out, ankles crossed.
      p.feet = [foot(r, 0, .2, .005, .06, [-.3, 0, .1], [1, 1, 0]), foot(r, 1, .23, .03, -.05, [-.3, 0, -.1], [1, 1, 0])];
      p.hands = [hand(r, 0, .13, -.2, .1, [-.2, -1, -.6], [-.3, 0, .6]), { thigh: 1, u: .4 }];
      break;
    case "armrest": {
      // Slid over to the sofa's arm and leaning on it, the forearm along its top and the head tipped toward it or away.
      settle(.12, 0);
      const shift = Math.max(0, Math.min(.32, size.arm - .2)), propped = k < .5, on = top + size.armTop + .03;
      p.root = [p.root[0], .005, arm * shift];
      p.pelvis = [.1, arm * .1, -arm * .08];
      p.chest = [.02, arm * (propped ? .3 : .2), -arm * .1];
      p.head = [-.12, propped ? arm * .25 : -arm * .05, arm * .12];
      p.hands[ai] = { at: abs(r, .13, on, arm * (size.arm + .02)), pole: [-.6, -1, arm * .5], turn: [0, 0, 0] };
      p.hands[1 - ai] = lap(ai ? 0 : 1, .48 + .05 * k);
      p.feet = [foot(r, 0, .1, 0, -.04 + arm * shift * .6), foot(r, 1, .04, 0, .04 + arm * shift * .6)];
      break;
    }
    case "cross": {
      // One knee over the other, the top foot hanging; hands together on the top knee.
      settle(.22, 0);
      const s = side(lead), under = r.joints[bone.shin[other]!]!;
      p.pelvis = [.13, s * .04, -s * .05];
      p.feet[lead] = { at: [under[0] + .1, under[1] - .2, under[2] + s * .05], pole: [.2, 1, -s * .6], turn: [-.4, 0, s * .2] };
      p.feet[other] = foot(r, other, .04, 0, -s * .02);
      p.hands = [{ thigh: lead, u: .85, across: -.03, lift: .02 }, { thigh: lead, u: .8, across: .03, lift: .03 }];
      break;
    }
    case "figure": {
      // An ankle on the other knee, that knee out to the side.
      settle(.25, 0);
      const s = side(lead), knee = r.joints[bone.shin[other]!]!;
      p.feet[lead] = { at: [knee[0] - .02, knee[1] + .07, knee[2] - s * .02], pole: [.15, .4, s], turn: [0, s * .5, -s * .5] };
      p.feet[other] = foot(r, other, .06, 0, -s * .03);
      // One hand on the raised knee, the other on the ankle crossed over its knee.
      p.hands[lead] = { thigh: lead, u: .92, lift: .03 };
      p.hands[other] = { at: [knee[0] - .14, knee[1] + .13, knee[2] - s * .01], pole: [-.3, -1, -s * .5], turn: [0, 0, s * .15] };
      break;
    }
    case "tuck": {
      // Turned a little toward the partner's side, one foot tucked under the other thigh on the cushion.
      settle(.18, 0);
      const s = -arm;
      p.pelvis = [.12, 0, -s * .25];
      p.chest = [.06, 0, -s * .1];
      p.head = [-.15, 0, -s * .1];
      p.feet[ai] = { at: abs(r, .02, .4 - .065 + .04, s * .12), pole: [.6, .3, -s], turn: [0, 0, s * 1.2] };
      p.feet[1 - ai] = foot(r, 1 - ai, .06, 0, 0);
      p.hands = [{ thigh: 0, u: .62 }, { thigh: 1, u: .62 }];
      break;
    }
    case "curl": {
      // Knees drawn up, feet on the cushion, arms around the knees, sideways against the backrest.
      settle(.12, .04);
      p.root = [-.06, .01, arm * .1];
      p.pelvis = [.25, 0, arm * .3];
      p.chest = [-.15, 0, 0];
      p.head = [-.05, arm * .12, -arm * .2];
      p.feet = [{ at: abs(r, .14, .42, -.06), pole: [.3, 1, 0], turn: [.3, 0, 0] }, { at: abs(r, .15, .42, .06), pole: [.3, 1, 0], turn: [.3, 0, 0] }];
      p.hands = [{ on: "chest", offset: [.24, .0, -.05], pole: [-.3, -.5, -1] }, { on: "chest", offset: [.24, -.02, .05], pole: [-.3, -.5, 1] }];
      break;
    }
    case "lie": {
      // Lying along the sofa on one side, the head up on the arm, the knees bent toward the other end.
      const s = arm, along = .36;
      p.root = [-.08, .07, s * .1];
      p.pelvis = [0, s * 1.28, 0];
      p.chest = [.1, 0, 0];
      p.head = [-.2, -s * .35, 0];
      p.feet = [{ at: abs(r, .12, .42, -s * along), pole: [1, .2, 0], turn: [0, -s * 1.2, 0] }, { at: abs(r, .08, .48, -s * (along - .04)), pole: [1, .3, 0], turn: [0, -s * 1.2, 0] }];
      // The lower arm bent in front of the chest, the upper one along the side to the hip.
      const pillow: HandGoal = { on: "chest", offset: [.2, .17, s * .04], pole: [-.3, -1, s * .3], turn: [0, 0, 0] };
      const hip: HandGoal = { on: "chest", offset: [.06, -.15, -s * .13], pole: [-.4, .2, -s], turn: [0, 0, 0] };
      p.hands = s > 0 ? [hip, pillow] : [pillow, hip];
      break;
    }
    case "phone": {
      // Head down over a phone held in both hands in the lap.
      settle(.24, .02); feet(.08, .05);
      p.head = [-.4, 0, 0];
      // The phone in the right hand, the left steadying it, clear of bulky coats over the lap.
      p.hands = [{ on: "chest", offset: [.24, -.01, -.025], pole: [-.4, -1, -.6], turn: [.2, 0, .3] }, { on: "chest", offset: [.24, 0, .045], pole: [-.4, -1, .6], turn: [.2, 0, -.3] }];
      p.props = ["phone"];
      break;
    }
  }
  return p;
}

/** A pose two people on one sofa hold together: `role` 0 or 1 tells who does what (0 leans, lies or is held). */
export function pairPose(key: PairKey, role: 0 | 1, r: RestSkeleton, place: RestPlace, v: number): HeldPose {
  const mate = place.mate, m = mate?.side ?? 1, gap = mate?.gap ?? .85, mi = m < 0 ? 0 : 1, top = seatTop(r);
  const p = sofaPose("settled", r, place, v);
  // Both shift toward each other: the one who leans in further, until the shoulders nearly touch.
  const near = Math.max(0, (gap - .44) / 2), slide = (role === 0 ? .6 : .4) * near * 2;
  p.root = [p.root[0], p.root[1], m * Math.min(.34, slide)];
  if (key === "lean" || key === "hold") {
    if (role === 0) {
      // The head on the partner's shoulder.
      p.pelvis = [.14, m * .08, -m * .1];
      p.chest = [.04, m * .26, -m * .12];
      p.head = [-.1, m * .38, m * .1];
    } else {
      // An arm along the backrest behind the partner, the head toward them.
      p.pelvis = [.15, -m * .03, 0];
      p.chest = [.04, -m * .04, m * .06];
      p.head = [-.16, m * .12, m * .22];
      // The arm round the partner's back, the hand on their far shoulder.
      if (key === "lean") p.hands[mi] = { at: abs(r, -.05, .69, m * (gap - Math.min(.34, near * 2 * .6) + .04)), pole: [-1, .1, 0], turn: [0, 0, m * .5] };
    }
    // Holding hands on the cushion between them.
    if (key === "hold") p.hands[mi] = { at: abs(r, .02, top + .08, m * gap / 2), pole: [-.3, -1, -m * .3], turn: [0, 0, -m * .5] };
    return p;
  }
  // Feet in the lap: one lies back against the sofa's arm, legs across the partner's thighs; the other rests a hand
  // on the shins.
  if (role === 0) {
    const lie = sofaPose("lie", r, { ...place, armrest: (-m) as -1 | 1 }, v);
    lie.root = [-.08, .07, m * .3];
    lie.feet = [{ at: abs(r, .17, .55, m * (gap - .14)), pole: [1, .6, 0], turn: [-.4, m * .6, 0] }, { at: abs(r, .2, .58, m * (gap - .08)), pole: [1, .6, 0], turn: [-.4, m * .6, 0] }];
    return lie;
  }
  p.root = [-.1, -.006, 0];
  p.hands[mi] = { on: "chest", offset: [.21, -.03, m * .06], pole: [-.3, -1, m * .3], turn: [0, 0, 0] };
  p.hands[1 - mi] = { thigh: (1 - mi) as 0 | 1, u: .5 };
  if (key === "lap") p.head = [-.4, 0, m * .25];
  return p;
}

// How far a tabletop stands over the seat, in the rest frame, when its furniture gives none.
const tableOver = .26;
/** The surfaces under and before a seated model, in its own frame: its seat (furnishing puts the seat a robot's seat
 * height over the model's origin, where the model's seat lies), the floor `floor` under the seat (else at the origin,
 * as a robot's feet are) and, at a table or desk, its top. */
export function seatSurfaces(r: RestSkeleton, place: RestPlace): SeatSurfaces {
  const seat = r.seat, top = place.kind === "table" || place.kind === "desk" ? seat + (place.top ?? tableOver) : undefined;
  return { seat, ...(place.floor !== undefined && { floor: seat - place.floor }), ...(top !== undefined && { top }),
    ...(place.front !== undefined && { front: place.front }), ...(place.back !== undefined && { back: place.back }) };
}

/** A held pose on a plain chair (no arms), or at a table: forearms on the tabletop, eating or working. */
export function chairPose(key: ChairKey | "eat" | "type", r: RestSkeleton, v: number, over = tableOver, step?: number): HeldPose {
  const p = base(r), lead: 0 | 1 = v < .5 ? 0 : 1, s = side(lead), k = (v * 5.1) % 1;
  p.root = [-.04, 0, 0];
  p.pelvis = [.06, 0, 0];
  p.chest = [.02, 0, 0];
  p.head = [-.08, 0, 0];
  // On a stone step the soles stand on the tread in front, higher than a floor would be, and close: people sit below.
  const lift = step === undefined ? 0 : Math.max(0, r.seat - step + soleBelowAnkle - ankle(r, 0)[1]), out = step === undefined ? .02 : -.07;
  const knee: Vec3 = step === undefined ? [1, .5, 0] : [.1, 1, 0];
  p.feet = [foot(r, 0, out + .05 * k, lift, -.02, undefined, knee), foot(r, 1, out + .05 - .05 * k, lift, .02, undefined, knee)];
  // The tabletop in the rest frame, `over` the seat.
  const top = seatTop(r) + over;
  if (key === "cross") {
    const under = r.joints[bone.shin[1 - lead]!]!;
    p.feet[lead] = { at: [under[0] + .1, under[1] - .2, under[2] + s * .05], pole: [.2, 1, -s * .6], turn: [-.4, 0, s * .2] };
    p.hands = [{ thigh: lead as 0 | 1, u: .85, across: -.03, lift: .02 }, { thigh: lead as 0 | 1, u: .8, across: .03, lift: .03 }];
  } else if (key === "back") {
    p.pelvis = [.22, 0, 0]; p.chest = [.12, 0, 0]; p.head = [-.3, 0, 0]; p.root = [-.06, .014, 0];
    p.feet = [foot(r, 0, out + .13, lift, -.03), foot(r, 1, out + .1, lift, .04)];
  } else if (key === "elbows" || key === "eat" || key === "type") {
    p.pelvis = [-.08, 0, 0]; p.chest = [-.14, 0, 0]; p.head = [-.12, 0, 0]; p.root = [.02, 0, 0];
    const reach = key === "type" ? .34 : .3, tall = over > tableOver;
    const wrist = top + (tall ? .046 : .015), poleY = tall ? .15 : -1, poleZ = tall ? 1 : .5;
    p.hands = [{ at: abs(r, reach, wrist, -.07), pole: [-.4, poleY, -poleZ], turn: [0, 0, .5] }, { at: abs(r, reach + .02, wrist, .07), pole: [-.4, poleY, poleZ], turn: [0, 0, -.5] }];
    if (key === "elbows") p.hands[lead as 0 | 1] = { at: abs(r, .2, top + .2, s * .04), pole: [.2, tall ? .15 : -1, s * (tall ? 1 : .4)], turn: [-.9, 0, -s * .3] };
    // The plate before them, the fork in the right hand; or the laptop.
    if (key === "eat") {
      p.props = ["fork", "plate"]; p.place = abs(r, .33, top, .02);
      // The other hand lies beside the plate, not on the food.
      p.hands[0] = { ...p.hands[0], at: abs(r, .2, wrist, -.16) };
    }
    if (key === "type") { p.props = ["laptop"]; p.place = abs(r, .37, top, 0); }
  }
  return p;
}

/** Lying in bed under the blanket: on the back, or turned to one side, the head rolled on the pillow. */
export function bedPose(turned: number, r: RestSkeleton): HeldPose {
  const p = base(r);
  p.pelvis = [0, turned * .25, 0];
  p.chest = [0, turned * .35, 0];
  p.head = [0, turned * .5, 0];
  return p;
}

/** Standing at a counter (the stove, the sink): hands on the worktop, the head down over it. */
export function counterPose(r: RestSkeleton, v: number, top = .54, front = .26): HeldPose {
  const p = base(r), k = (v * 3.7) % 1;
  p.pelvis = [-.04, 0, 0];
  p.chest = [-.12, 0, 0];
  p.head = [-.36, 0, 0];
  p.feet = [foot(r, 0, -.02 + .04 * k, 0, -.01, undefined, [1, 0, 0]), foot(r, 1, .03 - .04 * k, 0, .01, undefined, [1, 0, 0])];
  // Pot rests directly on the hob (`top` measured from floor); left palm grips the pan handle, right stirs with spoon.
  const potX = front + .24;
  p.hands = [{ at: [potX - .13, top + .085, -.05], pole: [-.55, -1, -.65], turn: [-.15, 0, .35] },
    { at: [potX + .05, top + .14, .02], pole: [-.5, -1, .65], turn: [.25, 0, -.25] }];
  p.props = ["spoon", "pot"];
  p.place = [potX, top, 0];
  return p;
}

/** A held pose in a surface train seat: upright cushioned hips, bent knees, grounded feet and varied relaxed hands. */
export function transitPose(key: TransitKey, r: RestSkeleton, v: number, windowSide: -1 | 1 = 1): HeldPose {
  const p = base(r), lead: 0 | 1 = v < .5 ? 0 : 1, k = (v * 6.7) % 1;
  p.root = [-.01, 0, 0];
  p.pelvis = [.03, 0, 0];
  p.chest = [.01, 0, 0];
  p.head = [-.05, 0, 0];
  p.lean = 1;
  // Tucked cleanly under the knees so feet ground on the carriage floor and clear the seat ahead.
  p.feet = [foot(r, 0, -.09 + .02 * k, 0, -.025, [0, 0, .05]), foot(r, 1, -.08 - .02 * k, 0, .025, [0, 0, -.05])];
  const lap = (i: 0 | 1, u: number, across = 0, lift = .008): HandGoal =>
    ({ thigh: i, u, across, lift, turn: [-.07, -side(i) * 1.32, -side(i) * .36] });
  if (key === "phone") {
    p.head = [-.28, 0, 0];
    p.hands = [
      { on: "chest", offset: [.21, .03, -.025], pole: [-.35, -1, -.55], turn: [.18, 0, .28] },
      { on: "chest", offset: [.21, .04, .04], pole: [-.35, -1, .55], turn: [.18, 0, -.28] },
    ];
    p.props = ["phone"];
  } else if (key === "window") {
    p.chest = [.01, 0, windowSide * .08];
    p.head = [-.04, 0, windowSide * .26];
    p.hands = [lap(0, .52 + .05 * k), lap(1, .56 - .05 * k)];
    p.hands[lead] = lap(lead, .42, -side(lead) * .025, .006);
  } else if (key === "folded") {
    p.head = [-.05, 0, -windowSide * .18];
    p.hands = [lap(0, .58, .022, .004), lap(1, .55, -.022, .008)];
  } else {
    p.hands = [lap(0, .56 + .06 * k), lap(1, .60 - .06 * k)];
  }
  return p;
}
