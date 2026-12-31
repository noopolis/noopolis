// A library person posed by the scene instead of by a motion: hands that hold an oar, feet on a deck. A pose starts from
// a frame of one of their own motions and turns bones about their joints, which come in a small file of their own. Only
// the bodies in that file can be posed: they share one skeleton.
import { BONES, FRAMES_ACROSS, MOTION_WIDTH, openPack, unzip, type LibraryPerson, type PeopleData, type Triple } from "./pack.ts";

type V = Triple;
type Q = readonly [x: number, y: number, z: number, w: number];
export type Side = "left" | "right";
/** The numbers of a pose: for each bone its turn (four), its place in metres (three) and one that is free. */
export const POSE = BONES * 8;

/** Bones by the number the bodies have them under; those of the right arm are 26 on, of its hand and leg likewise. */
const RIGHT = 26, CHEST = [1, 3, 4] as const, NECK = 6, HEAD = 7, ARM = 10, ARM2 = 11, FORE = 12, FORE2 = 13, WRIST = 14, THUMB = 15, INDEX = 18, LITTLE = 27, THIGH = 30, SHIN = 32;
const FEET = { left: 61, right: 64 } as const;
/** The bones a rig turns. A body in a draped cloth has bones of its own: no second one in the middle of a limb. */
interface Rig { readonly up: Int8Array; readonly limb: readonly Uint8Array[]; readonly chest: readonly number[]; readonly neck: number; readonly head: number; readonly arm: Readonly<Record<Side, readonly [number, number, number, number]>>; readonly sole: Readonly<Record<Side, readonly [round: number, x: number, z: number]>> }
/** The bone each bone hangs on; -1 for the root and for what no pose moves. */
const PARENT = ((): Int8Array => {
  const up = new Int8Array(BONES).fill(-1);
  for (let b = 1; b <= HEAD; b++) up[b] = b - 1;
  for (const by of [0, RIGHT]) {
    up[8 + by] = 5; for (let b = 9; b <= WRIST; b++) up[b + by] = b + by - 1;
    for (let b = THUMB; b < THIGH; b++) up[b + by] = (b - THUMB) % 3 ? b + by - 1 : WRIST + by;
    up[THIGH + by] = 0; for (let b = THIGH + 1; b < 34; b++) up[b + by] = b + by - 1;
    up[by ? FEET.right : FEET.left] = 33 + by;
  }
  return up;
})();
/** Every bone with all that hang on it. */
const limbsOf = (up: Int8Array): Uint8Array[] => Array.from({ length: BONES }, (_, b) => Uint8Array.from(Array.from({ length: BONES }, (_, i) => i).filter((i) => { let k = i; while (k !== b && k >= 0) k = up[k]!; return k === b; })));
const DRESSED: Rig = { up: PARENT, limb: limbsOf(PARENT), chest: CHEST, neck: NECK, head: HEAD, arm: { left: [ARM, ARM2, FORE, WRIST], right: [ARM + RIGHT, ARM2 + RIGHT, FORE + RIGHT, WRIST + RIGHT] }, sole: { left: [0, 0, 0], right: [0, 0, 0] } };
const DRAPED: Rig = (() => {
  const up = new Int8Array(BONES).fill(-1);
  for (const [b, on] of [[1, 0], [2, 1], [3, 2], [4, 3], [5, 4], [6, 5], [7, 3], [8, 7], [9, 8], [10, 9], [26, 0], [27, 26], [61, 27], [28, 3], [29, 28], [30, 29], [31, 30], [47, 0], [48, 47], [64, 48]] as const) up[b] = on;
  for (let n = 1; n < 16; n++) { up[10 + n] = 10; up[31 + n] = 31; }
  // Their feet stand turned out: how a sole made for the others lies under them.
  return { up, limb: limbsOf(up), chest: [1, 2, 3], neck: 5, head: 6, arm: { left: [8, 8, 9, 10], right: [29, 29, 30, 31] }, sole: { left: [0.499, -0.082, 0.001], right: [-0.476, 0.108, 0.014]} };
})();

export const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unitVector = (a: V): V => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** What of `a` stands square to the unit `n`, as a unit. */
const square = (a: V, n: V): V => unitVector(add(a, n, -dot(a, n)));
export const aboutAxis = (axis: V, angle: number): Q => { const s = Math.sin(angle / 2); return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)]; };
const times = (a: Q, b: Q): Q => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const turned = (q: Q, v: V): V => { const [x, y, z, w] = q, c = cross([x, y, z], v), d: V = [c[0] + w * v[0], c[1] + w * v[1], c[2] + w * v[2]]; return add(v, cross([x, y, z], d), 2); };
/** The shortest turn from one unit to another. */
const arc = (a: V, b: V): Q => { const c = cross(a, b), w = 1 + dot(a, b), l = Math.hypot(...c, w); return l < 1e-6 ? aboutAxis(square(Math.abs(a[0]) < .9 ? [1, 0, 0] : [0, 1, 0], a), Math.PI) : [c[0] / l, c[1] / l, c[2] / l, w / l]; };
const angleFrom = (a: V, b: V, axis: V): number => Math.atan2(dot(cross(a, b), axis), dot(a, b));
/** The turn that lays X, Y and Z on three units square to each other. */
export function turnOnto(x: V, y: V, z: V): Q {
  const t = x[0] + y[1] + z[2];
  if (t > 0) { const s = 2 * Math.sqrt(t + 1); return [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4]; }
  if (x[0] > y[1] && x[0] > z[2]) { const s = 2 * Math.sqrt(1 + x[0] - y[1] - z[2]); return [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s]; }
  if (y[1] > z[2]) { const s = 2 * Math.sqrt(1 + y[1] - x[0] - z[2]); return [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s]; }
  const s = 2 * Math.sqrt(1 + z[2] - x[0] - y[1]); return [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s];
}

/** A frame of the motions as a pose. */
function readFrame({ motion }: PeopleData, frame: number, out: Float32Array): void {
  const at = Math.floor(frame / FRAMES_ACROSS) * MOTION_WIDTH * 4 + (frame % FRAMES_ACROSS) * POSE;
  for (let b = 0; b < BONES; b++) {
    const k = b * 8, l = Math.hypot(motion[at + k]!, motion[at + k + 1]!, motion[at + k + 2]!, motion[at + k + 3]!);
    for (let n = 0; n < 4; n++) out[k + n] = motion[at + k + n]! / l;
    for (let n = 4; n < 7; n++) out[k + n] = motion[at + k + n]! / 32767 * 4;
  }
}
/** Writes a pose as a frame of the motions. */
export function writeFrame({ motion }: PeopleData, frame: number, pose: Float32Array): void {
  const at = Math.floor(frame / FRAMES_ACROSS) * MOTION_WIDTH * 4 + (frame % FRAMES_ACROSS) * POSE;
  for (let i = 0; i < POSE; i++) motion[at + i] = pose[i]! * ((i & 7) < 4 ? 32767 : 32767 / 4);
}
export const startOf = (frame: number): number => Math.floor(frame / FRAMES_ACROSS) * MOTION_WIDTH * 4 + (frame % FRAMES_ACROSS) * POSE;

/** The joints of the bodies that can be posed, by their person: metres, at rest. */
export async function readJoints(bytes: Uint8Array): Promise<ReadonlyMap<string, readonly V[]>> {
  const all = JSON.parse(new TextDecoder().decode(await unzip(openPack(bytes).part("joints")))) as Record<string, number[]>;
  return new Map(Object.entries(all).map(([id, at]) => [id, Array.from({ length: BONES }, (_, b): V => [at[b * 3]! / 1e4, at[b * 3 + 1]! / 1e4, at[b * 3 + 2]! / 1e4])]));
}
const quat = (pose: Float32Array, b: number): Q => [pose[b * 8]!, pose[b * 8 + 1]!, pose[b * 8 + 2]!, pose[b * 8 + 3]!];

const later = new Float32Array(POSE);
/** Brings a pose so much nearer to another. */
export function blendPose(pose: Float32Array, to: Float32Array, much: number): void {
  for (let k = 0; k < POSE; k += 8) {
    const way = pose[k]! * to[k]! + pose[k + 1]! * to[k + 1]! + pose[k + 2]! * to[k + 2]! + pose[k + 3]! * to[k + 3]! < 0 ? -much : much;
    let l = 0;
    for (let i = k; i < k + 4; i++) { pose[i] = pose[i]! * (1 - much) + to[i]! * way; l += pose[i]! ** 2; }
    l = Math.sqrt(l) || 1;
    for (let i = k; i < k + 4; i++) pose[i]! /= l;
    for (let i = k + 4; i < k + 7; i++) pose[i]! += (to[i]! - pose[i]!) * much;
  }
}
/** Sets one bone: its turn and its place. */
export function setBone(pose: Float32Array, bone: number, q: Q, [x, y, z]: V): void { pose.set([...q, x, y, z], bone * 8); }

/** One body to pose: +Z ahead, +X to its left, metres of the body as made. */
export class Puppet {
  readonly pose = new Float32Array(POSE);
  private readonly rest: readonly V[]; private readonly data: PeopleData; private readonly person: LibraryPerson; private readonly rig: Rig;
  constructor(person: LibraryPerson, data: PeopleData, rest: readonly V[]) { this.person = person; this.data = data; this.rest = rest; this.rig = person.id.startsWith("roman-toga-") ? DRAPED : DRESSED; }

  /** Takes a motion at a second, or walked so many metres. */
  take(clip: string, at = 0): this {
    const [first, frames, step, walk] = this.person.clips[clip]!, n = (walk ? at / walk : at) / step, whole = Math.floor(n), frame = ((whole % frames) + frames) % frames;
    readFrame(this.data, first + frame, this.pose); readFrame(this.data, first + (frame + 1) % frames, later);
    blendPose(this.pose, later, n - whole);
    return this;
  }
  /** Where a point of a bone at rest is now. */
  private of(bone: number, p: V): V { const k = bone * 8 + 4, { pose } = this, v = turned(quat(pose, bone), p); return [v[0] + pose[k]!, v[1] + pose[k + 1]!, v[2] + pose[k + 2]!]; }
  private at(bone: number): V { return this.of(bone, this.rest[bone]!); }
  /** Turns a bone and all that hang on it about a point. */
  private turn(bone: number, [a, c, d, w]: Q, [x, y, z]: V = this.at(bone)): void {
    const { pose } = this, limb = this.rig.limb[bone]!;
    // Written out: a crew has a hundred and more bodies with a dozen turns each in every frame.
    for (let i = 0; i < limb.length; i++) {
      const k = limb[i]! * 8, e = pose[k]!, f = pose[k + 1]!, g = pose[k + 2]!, h = pose[k + 3]!, px = pose[k + 4]! - x, py = pose[k + 5]! - y, pz = pose[k + 6]! - z;
      pose[k] = w * e + a * h + c * g - d * f; pose[k + 1] = w * f - a * g + c * h + d * e; pose[k + 2] = w * g + a * f - c * e + d * h; pose[k + 3] = w * h - a * e - c * f - d * g;
      const u = 2 * (c * pz - d * py), v = 2 * (d * px - a * pz), s = 2 * (a * py - c * px);
      pose[k + 4] = px + w * u + c * s - d * v + x; pose[k + 5] = py + w * v + d * u - a * s + y; pose[k + 6] = pz + w * s + a * v - c * u + z;
    }
  }
  /** Moves and turns the whole body about its own origin, with the three things they bear. */
  whole(q: Q, [x, y, z]: V, bears?: Float32Array): void {
    this.turn(0, q, [0, 0, 0]);
    for (let k = 4; k < 65 * 8; k += 8) { this.pose[k]! += x; this.pose[k + 1]! += y; this.pose[k + 2]! += z; }
    if (bears) for (let b = 0; b < 3; b++) setBone(bears, b, times(q, quat(bears, b)), add(turned(q, [bears[b * 8 + 4]!, bears[b * 8 + 5]!, bears[b * 8 + 6]!]), [x, y, z]));
  }
  /** Bends the back: forward, to the left and round to the left, radians, shared by three joints. */
  bend(forward: number, left = 0, round = 0): void { for (const b of this.rig.chest) this.turn(b, times(aboutAxis([0, 1, 0], round / 3), times(aboutAxis([0, 0, 1], -left / 3), aboutAxis([1, 0, 0], forward / 3)))); }
  /** Turns the head: down and round to the left. */
  look(down: number, round = 0): void { for (const b of [this.rig.neck, this.rig.head]) this.turn(b, times(aboutAxis([0, 1, 0], round / 2), aboutAxis([1, 0, 0], down / 2))); }

  shoulder(side: Side): V { return this.at(this.rig.arm[side][0]); }
  wrist(side: Side): V { return this.at(this.rig.arm[side][3]); }
  elbow(side: Side): V { return this.at(this.rig.arm[side][2]); }
  ankle(side: Side): V { return this.at(FEET[side]); }

  /** Bends a limb of two bones so that its end comes to a place, or as near as it reaches; `pole` is where the middle joint points. */
  private limb([a, a2, b, end]: readonly [number, number, number, number], goal: V, pole: V): void {
    const S = this.at(a), E = this.at(b), W = this.at(end), hinge = unitVector(turned(quat(this.pose, a), cross(add(this.rest[b]!, this.rest[a]!, -1), add(this.rest[end]!, this.rest[b]!, -1))));
    const long = Math.hypot(...add(E, S, -1)), fore = Math.hypot(...add(W, E, -1)), way = add(goal, S, -1), far = Math.min(long + fore - .002, Math.max(Math.abs(long - fore) + .02, Math.hypot(...way))), u = unitVector(way);
    const cos = Math.min(1, Math.max(-1, (long * long + far * far - fore * fore) / (2 * long * far))), out = square(pole, u), knee = add(add(S, u, long * cos), out, long * Math.sqrt(1 - cos * cos)), last = add(S, u, far);
    // First the way of the upper bone, then half of the twist at its root and half in its middle, so the skin turns softly.
    const along = unitVector(add(knee, S, -1)), swing = arc(unitVector(add(E, S, -1)), along), twist = angleFrom(square(turned(swing, hinge), along), square(cross(along, add(last, knee, -1)), along), along);
    this.turn(a, times(aboutAxis(along, twist / 2), swing), S); this.turn(a2, aboutAxis(along, twist / 2), S);
    this.turn(b, arc(unitVector(add(this.at(end), knee, -1)), unitVector(add(last, knee, -1))), knee);
  }
  /** Brings a wrist to a place, the elbow pointing to `pole`. */
  reach(side: Side, goal: V, pole: V): void { this.limb(this.rig.arm[side], goal, pole); }
  /** Puts an ankle to a place, the knee pointing to `pole`; the foot keeps its turn, tipped down by `tip`. */
  step(side: Side, goal: V, pole: V = [0, 0, 1], tip = 0): void {
    const by = side === "left" ? 0 : RIGHT, foot = FEET[side], was = quat(this.pose, foot);
    this.limb([THIGH + by, THIGH + 1 + by, SHIN + by, foot], goal, pole);
    const now = quat(this.pose, foot);
    this.turn(foot, times(times(aboutAxis([1, 0, 0], tip), was), [-now[0], -now[1], -now[2], now[3]]));
  }

  /** The way of the fingers, of the forefinger's side and of the palm, as the hand is now. */
  private hand(side: Side): readonly [fingers: V, across: V, palm: V] {
    const by = side === "left" ? 0 : RIGHT, q = quat(this.pose, WRIST + by), r = this.rest, w = r[WRIST + by]!, i = r[INDEX + by]!, l = r[LITTLE + by]!;
    const f = unitVector(add([(i[0] + l[0]) / 2, (i[1] + l[1]) / 2, (i[2] + l[2]) / 2], w, -1)), a = square(add(i, l, -1), f), p = side === "left" ? cross(f, a) : cross(a, f);
    return [turned(q, f), turned(q, a), turned(q, p)];
  }
  /** Closes a hand round a bar through `bar` that runs along `way`, the palm towards `palm`. `thick`: half the bar, metres. */
  grip(side: Side, bar: V, way: V, palm: V, pole: V, thick = .02): void {
    const by = side === "left" ? 0 : RIGHT, d = unitVector(way), S = this.shoulder(side), f = square(add(unitVector(add(bar, S, -1)), palm, .35), d), face = cross(f, d), p: V = dot(face, palm) < 0 ? [-face[0], -face[1], -face[2]] : face, a = side === "left" ? cross(p, f) : cross(f, p);
    this.reach(side, add(add(bar, f, -.088), p, -.022 - thick), pole);
    const [f0, a0] = this.hand(side), from = turnOnto(f0, a0, cross(f0, a0)), to = turnOnto(f, a, cross(f, a)), all = times(to, [-from[0], -from[1], -from[2], from[3]]);
    // Half of what the hand turns about the forearm is turned in its middle.
    const E = this.elbow(side), u = unitVector(add(this.wrist(side), E, -1)), half = Math.atan2(dot([all[0], all[1], all[2]], u), all[3]), roll = aboutAxis(u, half > Math.PI / 2 ? half - Math.PI : half < -Math.PI / 2 ? half + Math.PI : half);
    this.turn(FORE2 + by, roll, E);
    this.turn(WRIST + by, times(all, [-roll[0], -roll[1], -roll[2], roll[3]]));
    this.close(side, 1);
  }
  /** Bends the fingers: 0 as they are, 1 a fist round a bar. */
  close(side: Side, much: number): void {
    const by = side === "left" ? 0 : RIGHT, [f, a, p] = this.hand(side), bend = cross(f, p), over = cross(a, p);
    for (let n = INDEX; n < THIGH; n += 3) for (const [k, angle] of [[0, 1.05], [1, 1.35], [2, .8]] as const) this.turn(n + k + by, aboutAxis(bend, angle * much));
    for (const [k, angle] of [[0, .55], [1, .5], [2, .5]] as const) this.turn(THUMB + k + by, aboutAxis(over, angle * much));
  }
  /** A little before the mouth. */
  lips(): V { return this.of(this.rig.head, add(this.rest[this.rig.head]!, [0, .012, .135])); }
  /** A thing that moves with the head, made about its joint and moved by `off`, as bone `bone` of what they bear. */
  crown(bears: Float32Array, bone: number, off: V): void { const { head } = this.rig, q = quat(this.pose, head); setBone(bears, bone, q, add(this.at(head), turned(q, off))); }
  /** The soles that go with the feet, under the foot bones of what they bear. */
  soles(bears: Float32Array): void {
    for (const side of ["left", "right"] as const) { const foot = FEET[side], [round, x, z] = this.rig.sole[side]; setBone(bears, foot, times(quat(this.pose, foot), aboutAxis([0, 1, 0], round)), this.of(foot, [x, 0, z])); }
  }
}
