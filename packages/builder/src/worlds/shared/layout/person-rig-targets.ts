// What a posed person look (body-skeleton.ts, body-pose.ts) does with its body, read back as joint places and torso
// frames for a character on another rig: the noopolis.person-glb.v1 65-joint MPFB2 skeleton (three/person-glb-rig.ts).
// The look's bone matrices already hold every observed posture (walking, seated at a desk or on a sofa, asleep in
// bed, applauding at a window), so a character drawn from these targets sits, lies and reaches where the look does.
// Everything here is in the look's own model frame (+X ahead, +Y up, +Z its right) and units. Pure; looks only.
import type { CustomLook } from "@noopolis/model";
import { bone, type RestSkeleton, type SkeletonMeasures, type Triple } from "./body-skeleton.ts";

type Vec3 = Triple;

/** A body part's turn as three unit axes: its right, its up and the way it faces. */
export interface PartFrame { right: Vec3; up: Vec3; forward: Vec3 }
/** Procedural hand grip pose applied to MPFB2 finger phalanges. */
export type HandGrip = "wash" | "brush" | "cook" | "wheel";

/** One arm or leg: where it leaves the torso, bends and ends, and the tip past its end (hand or toes). A leg whose
 * look stands or sits also carries its sole: the floor under its heel and under its toes, posed with the foot. */
export interface LimbTargets { root: Vec3; middle: Vec3; end: Vec3; tip: Vec3; sole?: readonly [Vec3, Vec3] }

export interface RigTargets {
  // The look's rest model: a lying model's limbs rest along its length.
  kind: RestSkeleton["kind"];
  // The hips' pivot, where the character's root joint goes.
  pelvis: Vec3;
  pelvisFrame: PartFrame;
  chestFrame: PartFrame;
  headFrame: PartFrame;
  // The -Z side (its left) first.
  arms: [LimbTargets, LimbTargets];
  legs: [LimbTargets, LimbTargets];
  // Measured sofa cushion geometry in look units when seated on a sofa (from pose[0..2]).
  sofa?: { seat: number; front: number; back: number } | undefined;
  // Seated: the seat under the thighs, the floor under the feet, the tabletop before the hands, the cushion front and backrest.
  seat?: number;
  floor?: number;
  top?: number;
  front?: number;
  back?: number;
  // Sitting down or standing up: how far it has settled (0 standing to 1 seated), where it stands beside the seat and
  // the way it faces there; on a rolling chair, how far the chair is rolled out (0 tucked in to 1 turned out).
  settled?: number;
  stand?: Triple;
  facing?: Triple;
  roll?: number;
  // The standing look it sits down from or stands up to, and its size against this look's.
  from?: { targets: RigTargets; ratio: number };
  // Procedural hand grip when washing, brushing or cooking.
  grip?: HandGrip | undefined;
  // Hands holding or operating a prop (left, right): keep the prop pose and never force onto the lap.
  held?: readonly [boolean, boolean] | undefined;
  /** Which way the palms of holding hands face; else a hand turns only with its arm. */
  palms?: readonly [Triple, Triple] | undefined;
}

const sub = (a: readonly number[], b: readonly number[]): Vec3 => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
const dot = (a: readonly number[], b: readonly number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const cross = (a: readonly number[], b: readonly number[]): Vec3 =>
  [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
const unit = (a: readonly number[], fallback: Vec3): Vec3 => {
  const length = Math.hypot(a[0]!, a[1]!, a[2]!);
  return length > 1e-9 ? [a[0]! / length, a[1]! / length, a[2]! / length] : fallback;
};

/** A right-handed frame from an up direction and a rough right: right made square to up, forward = up x right. */
export function partFrame(up: readonly number[], right: readonly number[]): PartFrame {
  const u = unit(up, [0, 1, 0]), along = dot(right, u);
  const r = unit(sub(right, [u[0] * along, u[1] * along, u[2] * along]), Math.abs(u[2]) < .9 ? unit(cross([0, 0, 1], u), [0, 0, 1]) : [1, 0, 0]);
  return { right: r, up: u, forward: cross(u, r) };
}

// A bone's matrix (three rows of a 3x4, body-skeleton.ts) on a point, and its turn alone on a direction.
const placed = (pose: ArrayLike<number> | undefined, b: number, p: readonly number[]): Vec3 => {
  if (!pose) return [p[0]!, p[1]!, p[2]!];
  const o = b * 12;
  return [0, 4, 8].map((row) => pose[o + row]! * p[0]! + pose[o + row + 1]! * p[1]! + pose[o + row + 2]! * p[2]! + pose[o + row + 3]!) as Vec3;
};
const turned = (pose: ArrayLike<number> | undefined, b: number, d: readonly number[]): Vec3 => {
  if (!pose) return [d[0]!, d[1]!, d[2]!];
  const o = b * 12;
  return [0, 4, 8].map((row) => pose[o + row]! * d[0]! + pose[o + row + 1]! * d[1]! + pose[o + row + 2]! * d[2]!) as Vec3;
};
const turnFrame = (pose: ArrayLike<number> | undefined, b: number, frame: PartFrame): PartFrame =>
  partFrame(turned(pose, b, frame.up), turned(pose, b, frame.right));

/** The surfaces a seated look rests on, in its frame: the seat, the floor, the tabletop and the cushion front, if any. */
export interface SeatSurfaces { seat: number; floor?: number | undefined; top?: number | undefined; front?: number | undefined; back?: number | undefined;
  // Part way between standing beside the seat (`stand`) and seated on it, 0 to 1.
  settled?: number | undefined; stand?: Triple | undefined; facing?: Triple | undefined; roll?: number | undefined }

/** The joints and torso frames of a look posed by its bone matrices (`pose`, 18 bones of 12 floats), or at rest, and
 * seated the surfaces it rests on. */
export function rigTargets(rest: RestSkeleton, pose?: ArrayLike<number>, surfaces?: SeatSurfaces): RigTargets {
  const j = rest.joints, at = (b: number): Vec3 => placed(pose, b, j[b]!);
  // At rest the torso stands along pelvis to chest to head, its right across the hips and the shoulders.
  const pelvisRest = partFrame(sub(j[bone.chest]!, j[bone.pelvis]!), sub(j[bone.thigh[1]!]!, j[bone.thigh[0]!]!));
  const chestRest = partFrame(sub(j[bone.head]!, j[bone.chest]!), sub(j[bone.upperArm[1]!]!, j[bone.upperArm[0]!]!));
  const limb = (bones: readonly [number, number, number], tip: Vec3): LimbTargets =>
    ({ root: at(bones[0]), middle: at(bones[1]), end: at(bones[2]), tip: placed(pose, bones[2], tip) });
  const leg = (i: 0 | 1): LimbTargets => {
    const targets = limb([bone.thigh[i]!, bone.shin[i]!, bone.foot[i]!], rest.toes[i]), ankle = j[bone.foot[i]!]!, toes = rest.toes[i], floor = rest.ground;
    if (floor === undefined) return targets;
    return { ...targets, sole: [placed(pose, bone.foot[i]!, [ankle[0], floor, ankle[2]]), placed(pose, bone.foot[i]!, [toes[0], floor, toes[2]])] };
  };
  const side = (i: 0 | 1): [LimbTargets, LimbTargets] => [limb([bone.upperArm[i]!, bone.forearm[i]!, bone.hand[i]!], rest.handEnds[i]), leg(i)];
  const [leftArm, leftLeg] = side(0), [rightArm, rightLeg] = side(1);
  const sofa = rest.kind === "seated" && pose && pose[0]! > 0 && pose[1]! > 0
    ? { seat: pose[0]!, front: pose[1]!, back: pose[2]! } : undefined;
  return {
    kind: rest.kind,
    pelvis: at(bone.pelvis),
    pelvisFrame: turnFrame(pose, bone.pelvis, pelvisRest),
    chestFrame: turnFrame(pose, bone.chest, chestRest),
    headFrame: turnFrame(pose, bone.head, chestRest),
    arms: [leftArm, rightArm],
    legs: [leftLeg, rightLeg],
    ...(sofa && { sofa }),
    ...(rest.kind === "seated" && surfaces && { seat: surfaces.seat, ...(surfaces.floor !== undefined && { floor: surfaces.floor }),
      ...(surfaces.top !== undefined && { top: surfaces.top }), ...(surfaces.front !== undefined && { front: surfaces.front }),
      ...(surfaces.back !== undefined && { back: surfaces.back }), ...(surfaces.settled !== undefined && { settled: surfaces.settled }),
      ...(surfaces.stand && { stand: surfaces.stand }), ...(surfaces.facing && { facing: surfaces.facing }),
      ...(surfaces.roll !== undefined && { roll: surfaces.roll }) }),
  };
}

/** The middle of a posed person's skull, a little above lips that lie `mouth` up from the head joint. */
export function skullAt(rest: RestSkeleton, pose: ArrayLike<number> | undefined, mouth = .013): Triple {
  const j = rest.joints, neck = j[bone.head]!, up = unit(sub(neck, j[bone.chest]!), [0, 1, 0]), rise = mouth + .037;
  return placed(pose, bone.head, [neck[0] + up[0] * rise + .018, neck[1] + up[1] * rise, neck[2] + up[2] * rise]);
}

/** The leg's length at rest (hip to knee to ankle), which sizes a character to the look it replaces. */
export function restLegLength(rest: RestSkeleton): number {
  const j = rest.joints, length = (a: number, b: number): number => Math.hypot(...sub(j[a]!, j[b]!));
  return length(bone.thigh[0]!, bone.shin[0]!) + length(bone.shin[0]!, bone.foot[0]!);
}

/** A person look drawn as an authored character (three/person-glb-layer.ts): which character, the look's rest model
 * and measures, its bone matrices this frame, and the face's signals (idle clock in seconds, mid-blink, jaw open). */
export interface PersonCharacterDraw {
  character: string;
  // The person's look on a customizable base (model appearance-custom.ts); absent on an authored character.
  custom?: CustomLook | undefined;
  id: string;
  rest: RestSkeleton;
  measures: SkeletonMeasures;
  pose?: Float32Array | undefined;
  // Seated, the surfaces it rests on in the look's frame.
  surfaces?: SeatSurfaces | undefined;
  // Sitting down or standing up, the standing look it moves from or to: its rest, its pose and its size against this one.
  standing?: { rest: RestSkeleton; pose?: Float32Array | undefined; ratio: number } | undefined;
  // The person's standing leg, hip to knee to ankle, in the look's units: what sizes the character.
  legs: number;
  /** In bed: how much of its legs is out from under the blanket (bed-motion.ts legsOut). */
  legsShown?: number | undefined;
  time: number;
  blink: boolean;
  talk: number;
  grip?: HandGrip | undefined;
  held?: readonly [boolean, boolean] | undefined;
  // What its body does when no look poses it: a rider in a car (three/car-riders.ts), in units of its own scale.
  targets?: RigTargets | undefined;
}
