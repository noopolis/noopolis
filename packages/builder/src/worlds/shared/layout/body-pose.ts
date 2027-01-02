// A body pose and how it bends the skeleton (body-skeleton.ts): the torso by three joint angles, each hand and foot
// by inverse kinematics to a point with a pole for the elbow or knee, as the procedural animals study does (an
// analytic two-bone solve with a soft reach, so a straightening limb never snaps). Solved once a frame per posed body
// into one 3x4 matrix a bone. Looks only.
import { bone, boneCount, poseFloats, type Mat3, type RestSkeleton, type Triple } from "./body-skeleton.ts";

type Vec3 = Triple;

/** A hand's or foot's goal: the wrist or ankle `at`, the way the elbow or knee points (`pole`), and how the hand or
 * foot turns at the end (pitch, roll, yaw about the body's axes: a hand is relative to its forearm, a foot absolute). */
export interface LimbGoal { at: Vec3; pole: Vec3; turn?: Vec3 | undefined }

/** A pose in the body's own frame (+X ahead, +Y up, +Z to its right), in model units: where the hips sit, how the
 * pelvis, chest and head turn (pitch forward, roll toward +Z, yaw toward -Z... as rotations about Z, X and Y), and
 * where each hand and foot goes, the -Z side first. */
export interface BodyPose {
  root: Vec3;
  pelvis: Vec3;
  chest: Vec3;
  head: Vec3;
  hands: [LimbGoal, LimbGoal];
  feet: [LimbGoal, LimbGoal];
  // How much the back seeks a backrest behind it (0 to 1), which the acting slides the hips for (body-acting.ts).
  lean?: number | undefined;
  // Where the things it uses lie (the prop bone's place): a laptop or a plate on the table, a pot on the stove.
  place?: Vec3 | undefined;
}

const identity = (): Mat3 => [1, 0, 0, 0, 1, 0, 0, 0, 1];
export function mul(a: Mat3, b: Mat3): Mat3 {
  const o = identity();
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = a[r * 3]! * b[c]! + a[r * 3 + 1]! * b[3 + c]! + a[r * 3 + 2]! * b[6 + c]!;
  return o;
}
export const apply = (m: Mat3, v: readonly number[]): Vec3 => [m[0] * v[0]! + m[1] * v[1]! + m[2] * v[2]!, m[3] * v[0]! + m[4] * v[1]! + m[5] * v[2]!,
  m[6] * v[0]! + m[7] * v[1]! + m[8] * v[2]!];
const add = (a: readonly number[], b: readonly number[]): Vec3 => [a[0]! + b[0]!, a[1]! + b[1]!, a[2]! + b[2]!];
const sub = (a: readonly number[], b: readonly number[]): Vec3 => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
const scale = (a: readonly number[], k: number): Vec3 => [a[0]! * k, a[1]! * k, a[2]! * k];
const dot = (a: readonly number[], b: readonly number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const cross = (a: readonly number[], b: readonly number[]): Vec3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
const length = (a: readonly number[]): number => Math.hypot(a[0]!, a[1]!, a[2]!);
const unit = (a: readonly number[]): Vec3 => { const l = length(a) || 1; return [a[0]! / l, a[1]! / l, a[2]! / l]; };

/** Rotation by pitch (about Z, +X toward +Y), roll (about X, +Y toward +Z) and yaw (about Y, +X toward -Z), applied
 * roll first, then pitch, then yaw. */
export function euler([pitch, roll, yaw]: readonly number[]): Mat3 {
  const cp = Math.cos(pitch!), sp = Math.sin(pitch!), cr = Math.cos(roll!), sr = Math.sin(roll!), cy = Math.cos(yaw!), sy = Math.sin(yaw!);
  const rz: Mat3 = [cp, -sp, 0, sp, cp, 0, 0, 0, 1], rx: Mat3 = [1, 0, 0, 0, cr, -sr, 0, sr, cr], ry: Mat3 = [cy, 0, sy, 0, 1, 0, -sy, 0, cy];
  return mul(ry, mul(rz, rx));
}

// The rotation taking a bone along `from` (bent toward `fromPole`) to lie along `to` (bent toward `toPole`).
function between(from: Vec3, fromPole: Vec3, to: Vec3, toPole: Vec3): Mat3 {
  const frame = (d: Vec3, p: Vec3): [Vec3, Vec3, Vec3] => {
    const x = unit(d);
    let y = sub(p, scale(x, dot(p, x)));
    if (length(y) < 1e-6) y = Math.abs(x[1]) < .9 ? sub([0, 1, 0], scale(x, x[1])) : sub([1, 0, 0], scale(x, x[0]));
    const yy = unit(y);
    return [x, yy, cross(x, yy)];
  };
  const [a, b, c] = frame(from, fromPole), [d, e, f] = frame(to, toPole);
  // R = [d e f] [a b c]^T
  const o = identity();
  for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) o[r * 3 + k] = d[r]! * a[k]! + e[r]! * b[k]! + f[r]! * c[k]!;
  return o;
}

/** How far a two-bone limb reaches before twoBone starts easing it toward its length (97% of it, or its rest reach). */
export function softReach(l1: number, l2: number, rest = 0): number {
  return Math.max(Math.max((l1 + l2) * .999, rest + 1e-5) * .97, rest);
}

/** Two-bone inverse kinematics: from a root, bones `l1` and `l2` toward `target`, the middle joint toward `pole`.
 * Reach past 97% of the limb eases toward its length, so a straightening knee never snaps. Returns the middle joint
 * and the end. */
export function twoBone(root: Vec3, target: Vec3, l1: number, l2: number, pole: Vec3, rest = 0, fallback: Vec3 = [0, -1, 0]): [Vec3, Vec3] {
  // The soft zone starts past the limb's own rest reach, so a limb asked to stay as drawn stays as drawn.
  const toward = sub(target, root), max = Math.max((l1 + l2) * .999, rest + 1e-5), min = Math.abs(l1 - l2) + 1e-4, soft = softReach(l1, l2, rest);
  let d = length(toward);
  if (d > soft) d = soft + (max - soft) * (1 - Math.exp(-(d - soft) / (max - soft)));
  d = Math.max(min, d);
  // When the pole lines up with the limb, its bend fades into a fallback's, so the elbow or knee never flips over.
  const along = unit(toward), flat = (v: Vec3): Vec3 => sub(v, scale(along, dot(v, along)));
  const bend = flat(pole), sure = Math.min(1, length(bend) / (length(pole) * .5 || 1)), spare = flat(fallback);
  const steady = length(spare) > 1e-6 ? unit(spare) : unit(cross(along, [0, 0, 1]));
  const mixed = add(scale(steady, 1 - sure), scale(length(bend) > 1e-9 ? unit(bend) : steady, sure));
  const side = length(mixed) > 1e-6 ? unit(mixed) : steady;
  const cos = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))), sin = Math.sqrt(1 - cos * cos);
  const middle = add(root, add(scale(along, l1 * cos), scale(side, l1 * sin)));
  return [middle, add(root, scale(along, d))];
}

// How a rest limb bends: away from its chord, or for a straight limb the given way.
function restPole(a: Vec3, b: Vec3, c: Vec3, straight: Vec3): Vec3 {
  const chord = unit(sub(c, a)), off = sub(sub(b, a), scale(chord, dot(sub(b, a), chord)));
  return length(off) > 1e-3 ? unit(off) : straight;
}

/** The rest pose: every bone where it was drawn. */
export function restPose(rest: RestSkeleton): BodyPose {
  const j = rest.joints, limb = (end: number, middle: number, start: number, straight: Vec3): LimbGoal =>
    ({ at: [...j[end]!], pole: restPole(j[start]!, j[middle]!, j[end]!, straight) });
  return { root: [0, 0, 0], pelvis: [0, 0, 0], chest: [0, 0, 0], head: [0, 0, 0],
    hands: [0, 1].map((i) => limb(bone.hand[i]!, bone.forearm[i]!, bone.upperArm[i]!, [-1, 0, 0])) as [LimbGoal, LimbGoal],
    feet: [0, 1].map((i) => limb(bone.foot[i]!, bone.shin[i]!, bone.thigh[i]!, [1, 0, 0])) as [LimbGoal, LimbGoal] };
}

/** Where each joint of a solved pose lies and how each bone turns from rest. */
export interface SolvedPose { at: Vec3[]; turn: Mat3[] }

/** Bends the rest skeleton into a pose. */
export function solvePose(rest: RestSkeleton, pose: BodyPose): SolvedPose {
  const j = rest.joints, at: Vec3[] = j.map((p): Vec3 => [...p]), turn: Mat3[] = Array.from({ length: boneCount }, identity);
  const set = (b: number, place: Vec3, r: Mat3): void => { at[b] = place; turn[b] = r; };
  const child = (b: number, parent: number, local: Mat3): void =>
    set(b, add(at[parent]!, apply(turn[parent]!, sub(j[b]!, j[parent]!))), mul(turn[parent]!, local));
  set(bone.pelvis, add(j[bone.pelvis]!, pose.root), euler(pose.pelvis));
  child(bone.chest, bone.pelvis, euler(pose.chest));
  child(bone.head, bone.chest, euler(pose.head));
  child(bone.jaw, bone.head, identity());
  const limb = (bones: readonly [number, number, number], parent: number, goal: LimbGoal, straight: Vec3, absolute: boolean, fallback: Vec3): void => {
    const [a, b, c] = bones, start = add(at[parent]!, apply(turn[parent]!, sub(j[a]!, j[parent]!)));
    const l1 = length(sub(j[b]!, j[a]!)), l2 = length(sub(j[c]!, j[b]!)), pole0 = restPole(j[a]!, j[b]!, j[c]!, straight);
    const [middle, tip] = twoBone(start, goal.at, l1, l2, goal.pole, length(sub(j[c]!, j[a]!)), fallback);
    set(a, start, between(sub(j[b]!, j[a]!), pole0, sub(middle, start), goal.pole));
    set(b, middle, between(sub(j[c]!, j[b]!), pole0, sub(tip, middle), goal.pole));
    const extra = goal.turn ? euler(goal.turn) : identity();
    set(c, tip, absolute ? extra : mul(turn[b]!, extra));
  };
  set(bone.prop, pose.place ? [...pose.place] : [0, 0, 0], identity());
  for (const i of [0, 1]) {
    limb([bone.upperArm[i]!, bone.forearm[i]!, bone.hand[i]!], bone.chest, pose.hands[i]!, [-1, 0, 0], false, [-.3, -.3, i ? 1 : -1]);
    limb([bone.thigh[i]!, bone.shin[i]!, bone.foot[i]!], bone.pelvis, pose.feet[i]!, [1, 0, 0], true, [1, .3, 0]);
  }
  return { at, turn };
}

/** A solved pose as one 3x4 matrix a bone (twelve floats, row by row), the bone matrices the painters skin by. */
export function skinMatrices(rest: RestSkeleton, solved: SolvedPose, out = new Float32Array(poseFloats)): Float32Array {
  for (let b = 1; b < boneCount; b++) {
    const r = solved.turn[b]!, t = sub(solved.at[b]!, apply(r, rest.joints[b]!)), o = b * 12;
    for (let row = 0; row < 3; row++) {
      out[o + row * 4] = r[row * 3]!; out[o + row * 4 + 1] = r[row * 3 + 1]!; out[o + row * 4 + 2] = r[row * 3 + 2]!; out[o + row * 4 + 3] = t[row]!;
    }
  }
  return out;
}

/** Where a hand's wrist and a foot's ankle end up in a solved pose, for contact checks. */
export const wristOf = (solved: SolvedPose, side: 0 | 1): Vec3 => solved.at[bone.hand[side]!]!;
export const ankleOf = (solved: SolvedPose, side: 0 | 1): Vec3 => solved.at[bone.foot[side]!]!;

// A point and a direction given in the chest's frame of a pose, in the body's: so a stretch goes up over the head and a
// hand to the face finds the face however the body leans.
export function chestFrame(rest: RestSkeleton, p: BodyPose): (offset: readonly number[]) => Vec3 {
  const j = rest.joints, pelvis = euler(p.pelvis), turn = mul(pelvis, euler(p.chest));
  const pivot = apply(pelvis, [j[bone.chest]![0] - j[bone.pelvis]![0], j[bone.chest]![1] - j[bone.pelvis]![1], j[bone.chest]![2] - j[bone.pelvis]![2]]);
  const base: Vec3 = [j[bone.pelvis]![0] + p.root[0] + pivot[0], j[bone.pelvis]![1] + p.root[1] + pivot[1], j[bone.pelvis]![2] + p.root[2] + pivot[2]];
  return (o) => { const v = apply(turn, o); return [base[0] + v[0], base[1] + v[1], base[2] + v[2]]; };
}
export const turned = (rest: RestSkeleton, p: BodyPose): ((d: readonly number[]) => Vec3) => {
  const turn = mul(euler(p.pelvis), euler(p.chest));
  return (d) => apply(turn, d);
};
