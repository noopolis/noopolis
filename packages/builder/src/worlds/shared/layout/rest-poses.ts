// The held poses of a person at rest (body-acting.ts picks them over time): on a sofa, on a chair or at a table, in
// bed, and standing at a counter. Each is built on the model's rest skeleton (body-skeleton.ts) in its own frame, +X
// ahead and +Z to its right, and leaves its hands to contacts the acting resolves on the posed body (a thigh, a knee,
// the armrest, a partner's shoulder). Numbers are model units (a standing person is about 1.03 tall). Looks only.
import { bone, type RestSkeleton, type Triple } from "./body-skeleton.ts";
import { restPose, type BodyPose, type LimbGoal } from "./body-pose.ts";

type Vec3 = Triple;

/** What a resting body rests on and who is beside it. `armrest` is the side (sign of +Z) of a sofa's arm; `mate` the
 * side and distance (model units) of someone seated next to it on the same seat. */
export type RestKind = "sofa" | "chair" | "table" | "bed" | "stove" | "desk";
export interface RestPlace {
  kind: RestKind;
  armrest?: -1 | 1 | undefined;
  mate?: { side: -1 | 1; gap: number } | undefined;
}

/** Where a hand goes: a goal of its own, or a contact on the posed body: along a thigh (0 hip, 1 knee), or a point
 * held in the head's or chest's own frame (a hand under the cheek follows the head). */
export type HandGoal = LimbGoal | { thigh: 0 | 1; u: number; across?: number; lift?: number; turn?: Vec3 }
  | { on: "head" | "chest"; offset: Vec3; pole: Vec3; turn?: Vec3 };
export interface HeldPose extends Omit<BodyPose, "hands"> { hands: [HandGoal, HandGoal]; props?: readonly Prop[] }
/** Something a hand holds while the pose lasts. */
export type Prop = "phone" | "cup" | "laptop" | "spoon" | "fork";

export type SofaKey = "settled" | "back" | "slouch" | "armrest" | "cross" | "figure" | "tuck" | "curl" | "lie" | "phone";
export type PairKey = "lean" | "hold" | "feet" | "lap";
export type ChairKey = "settled" | "cross" | "elbows" | "back";

const add = (a: readonly number[], x: number, y: number, z: number): Vec3 => [a[0]! + x, a[1]! + y, a[2]! + z];
const side = (i: number): -1 | 1 => i ? 1 : -1;
// A point in the body frame given as drawn at rest (hips at 0.42 on a seat, 0.45 standing), raised with the model.
const abs = (r: RestSkeleton, x: number, y: number, z: number): Vec3 => [x, y + r.joints[bone.pelvis]![1] - (r.kind === "seated" ? .42 : .45), z];
const down: Vec3 = [-.3, -1, 0];

// The rest pose with hands on the thighs and both feet flat, a little apart.
function base(r: RestSkeleton): HeldPose {
  const p = restPose(r);
  return { ...p, hands: [{ thigh: 0, u: .55 }, { thigh: 1, u: .55 }] };
}
const ankle = (r: RestSkeleton, i: number): Vec3 => r.joints[bone.foot[i]!]!;
const foot = (r: RestSkeleton, i: number, x: number, y: number, z: number, turn?: Vec3, pole: Vec3 = [1, .5, 0]): LimbGoal =>
  ({ at: add(ankle(r, i), x, y, z), pole, ...(turn && { turn }) });
const shoulder = (r: RestSkeleton, i: number): Vec3 => r.joints[bone.upperArm[i]!]!;
const hand = (r: RestSkeleton, i: number, x: number, y: number, z: number, pole: Vec3 = down, turn?: Vec3): LimbGoal =>
  ({ at: add(shoulder(r, i), x, y, z), pole, ...(turn && { turn }) });

/** A held pose on a sofa. `v` (0 to 1) picks the side and the small differences, so two people never mirror. */
export function sofaPose(key: SofaKey, r: RestSkeleton, place: RestPlace, v: number): HeldPose {
  const p = base(r), lead: 0 | 1 = v < .5 ? 0 : 1, other: 0 | 1 = lead ? 0 : 1, arm = place.armrest ?? (v < .5 ? -1 : 1), ai = arm < 0 ? 0 : 1;
  const k = (v * 7.3) % 1;
  // Back in the cushions: hips to the backrest, the back reclined against it, the head level again.
  // The pelvis rolls back on its sit bones, so a recline lifts the hip joints a little.
  const settle = (recline: number, slide: number): void => {
    p.root = [slide - .1, -.006 + recline * .07, 0];
    p.pelvis = [recline * .6, 0, 0];
    p.chest = [recline * .4, 0, 0];
    p.head = [-recline * .85, 0, 0];
  };
  // Feet on the floor, ahead of the knees by `forward` wherever the hips now sit.
  const feet = (forward: number, spread: number): void => {
    const x = p.root[0] + .1;
    p.feet = [foot(r, 0, x + forward + .03 * k, 0, -spread, [0, 0, .12]), foot(r, 1, x + forward - .05 * k + .04, 0, spread, [0, 0, -.12])];
  };
  switch (key) {
    case "settled": settle(.2, 0); feet(.03, .03); p.hands = [{ thigh: 0, u: .5 + .15 * k }, { thigh: 1, u: .7 - .2 * k }]; break;
    case "back":
      settle(.32, .02); feet(.07, .06);
      p.hands = [{ thigh: 0, u: .45 }, { thigh: 1, u: .45 }];
      // One hand on the belly.
      p.hands = lead ? [p.hands[0], hand(r, 1, .12, -.15, -.09, [-.2, -1, .6], [-.3, 0, -.6])] : [hand(r, 0, .12, -.15, .09, [-.2, -1, -.6], [-.3, 0, .6]), p.hands[1]];
      break;
    case "slouch":
      settle(.5, .1); p.root = [.02, .012, 0];
      // Legs out, ankles crossed.
      p.feet = [foot(r, 0, .2, .005, .06, [-.3, 0, .1], [1, 1, 0]), foot(r, 1, .23, .03, -.05, [-.3, 0, -.1], [1, 1, 0])];
      p.hands = [hand(r, 0, .13, -.2, .1, [-.2, -1, -.6], [-.3, 0, .6]), { thigh: 1, u: .4 }];
      break;
    case "armrest": {
      // Over toward the sofa's arm, the elbow on it and the head on that hand, or the forearm along it.
      settle(.15, 0);
      p.root = [-.08, .005, arm * .2];
      p.pelvis = [.1, arm * .08, -arm * .06];
      p.chest = [.06, arm * .22, -arm * .08];
      const propped = k < .5;
      p.head = [-.15, -arm * .05 + (propped ? arm * .22 : 0), arm * .1];
      const rested: HandGoal = propped ? { on: "head", offset: [.07, .03, arm * .085], pole: [-.1, -1, arm * .4], turn: [-1.2, 0, -arm * .3] }
        : { at: abs(r, .19, .52, arm * .46), pole: [-.6, -1, arm * .2], turn: [0, 0, 0] };
      p.hands[ai] = rested;
      p.hands[1 - ai] = { thigh: (1 - ai) as 0 | 1, u: .6 };
      p.feet = [foot(r, 0, .1, 0, -.04 + arm * .1), foot(r, 1, .04, 0, .04 + arm * .1)];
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
      p.hands = [{ thigh: lead, u: .75, lift: .02 }, { thigh: other, u: .6 }];
      if (lead) p.hands = [p.hands[1]!, p.hands[0]!];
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
      p.hands = [{ thigh: 0, u: .5 }, { thigh: 1, u: .5 }];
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
      p.head = [-.55, 0, 0];
      p.hands = [{ on: "chest", offset: [.21, .02, -.035], pole: [-.4, -1, -.6], turn: [.3, 0, .4] }, { on: "chest", offset: [.22, .03, .035], pole: [-.4, -1, .6], turn: [.3, 0, -.4] }];
      p.props = ["phone"];
      break;
    }
  }
  return p;
}

/** A pose two people on one sofa hold together: `role` 0 or 1 tells who does what (0 leans, lies or is held). */
export function pairPose(key: PairKey, role: 0 | 1, r: RestSkeleton, place: RestPlace, v: number): HeldPose {
  const mate = place.mate, m = mate?.side ?? 1, gap = mate?.gap ?? .85, mi = m < 0 ? 0 : 1;
  const p = sofaPose("settled", r, place, v);
  // Both shift toward each other.
  p.root = [-.1, .008, m * .19];
  if (key === "lean" || key === "hold") {
    if (role === 0) {
      // The head on the partner's shoulder.
      p.pelvis = [.12, m * .1, -m * .08];
      p.chest = [.08, m * .22, -m * .1];
      p.head = [-.12, m * .3, m * .08];
      if (key === "hold") p.hands[mi] = { on: "chest", offset: [.2, -.06, m * .2], pole: [-.3, -1, -m] };
    } else {
      // An arm along the backrest behind the partner, or around them.
      p.pelvis = [.12, -m * .03, 0];
      p.chest = [.08, -m * .05, m * .05];
      p.head = [-.18, m * .1, m * .2];
      p.hands[mi] = key === "hold" ? { at: abs(r, -.02, .64, m * (gap * .62)), pole: [-.2, .4, -m], turn: [0, 0, m * .4] }
        : { at: abs(r, -.2, .84, m * (gap * .5)), pole: [-.4, 1, 0], turn: [0, 0, -m * .6] };
    }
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

/** A held pose on a plain chair (no arms), or at a table: forearms on the tabletop, eating or working. */
export function chairPose(key: ChairKey | "eat" | "type", r: RestSkeleton, v: number, table = .78): HeldPose {
  const p = base(r), lead: 0 | 1 = v < .5 ? 0 : 1, s = side(lead), k = (v * 5.1) % 1;
  p.root = [-.04, 0, 0];
  p.pelvis = [.06, 0, 0];
  p.chest = [.02, 0, 0];
  p.head = [-.08, 0, 0];
  p.feet = [foot(r, 0, .02 + .05 * k, 0, -.02), foot(r, 1, .07 - .05 * k, 0, .02)];
  // The tabletop in model units, a little above the thighs in front.
  const top = table;
  if (key === "cross") {
    const under = r.joints[bone.shin[1 - lead]!]!;
    p.feet[lead] = { at: [under[0] + .1, under[1] - .2, under[2] + s * .05], pole: [.2, 1, -s * .6], turn: [-.4, 0, s * .2] };
    p.hands = [{ thigh: lead as 0 | 1, u: .85, across: -.03, lift: .02 }, { thigh: lead as 0 | 1, u: .8, across: .03, lift: .03 }];
  } else if (key === "back") {
    p.pelvis = [.22, 0, 0]; p.chest = [.12, 0, 0]; p.head = [-.3, 0, 0]; p.root = [-.06, .014, 0];
    p.feet = [foot(r, 0, .15, 0, -.03), foot(r, 1, .12, 0, .04)];
  } else if (key === "elbows" || key === "eat" || key === "type") {
    p.pelvis = [-.08, 0, 0]; p.chest = [-.14, 0, 0]; p.head = [-.12, 0, 0]; p.root = [.02, 0, 0];
    const reach = key === "type" ? .34 : .3;
    p.hands = [{ at: abs(r, reach, top + .015, -.07), pole: [-.4, -1, -.5], turn: [0, 0, .5] }, { at: abs(r, reach + .02, top + .015, .07), pole: [-.4, -1, .5], turn: [0, 0, -.5] }];
    if (key === "elbows") p.hands[lead as 0 | 1] = { at: abs(r, .2, top + .2, s * .04), pole: [.2, -1, s * .4], turn: [-.9, 0, -s * .3] };
    if (key === "eat") p.props = lead ? ["fork"] : ["fork"];
    if (key === "type") p.props = ["laptop"];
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
export function counterPose(r: RestSkeleton, v: number, top = .62): HeldPose {
  const p = base(r), k = (v * 3.7) % 1;
  p.pelvis = [-.04, 0, 0];
  p.chest = [-.12, 0, 0];
  p.head = [-.38, 0, 0];
  p.feet = [foot(r, 0, -.02 + .04 * k, 0, -.01, undefined, [1, 0, 0]), foot(r, 1, .03 - .04 * k, 0, .01, undefined, [1, 0, 0])];
  p.hands = [{ at: abs(r, .26, top, -.11), pole: [-.6, -1, -.6], turn: [-.2, 0, .4] }, { at: abs(r, .28, top + .02, .1), pole: [-.6, -1, .6], turn: [-.2, 0, -.4] }];
  return p;
}
