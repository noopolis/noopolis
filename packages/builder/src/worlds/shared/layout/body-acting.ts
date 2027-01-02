// How a person at rest acts over time: which held pose (rest-poses.ts) they settle into and when they change it, two
// people on one sofa sometimes together (holding hands), and the fine motion on top: breath in
// the chest, weight shifts, a gaze that springs between places and turns to whoever speaks, hands that gesture while
// talking, a stretch or a hand to the face now and then, a foot that taps. A pure function of the idle clock (body-idle.ts)
// and the ids, like every idle signal, so a seek or a replay shows the same pose. Changes spring in closed form
// (idle-signals.ts springStep): a little overshoot, then still. Looks only.
import { liveNoise, smooth, type SpeechPose } from "../../core/index.ts";
import { bone, boneOf, skinPoint, type RestSkeleton, type SkeletonMeasures, type Triple } from "./body-skeleton.ts";
import { chestFrame, skinMatrices, solvePose, turned, type BodyPose, type LimbGoal, type SolvedPose } from "./body-pose.ts";
import { beat, envelope, habit, pulse, slotUnit, springHold, springStep, swing } from "./idle-signals.ts";
import { asidePose } from "./aside-pose.ts";
import { isAside } from "./asides.ts";
import { forkWay, gesturePose, gestureProps, type PosedGesture } from "./gesture-pose.ts";
import { homeActMotion, homeActPose, standing } from "./home-poses.ts";
import { SIP_LASTS } from "./mind-gestures.ts";
import { flaskSip } from "./post-poses.ts";
import { bedPose, chairPose, counterPose, pairPose, sofaPose, transitPose, type ChairKey, type HandGoal, type HeldPose, type Prop,
  type RestPlace, type SofaKey, type TransitKey } from "./rest-poses.ts";

type Vec3 = Triple;

export interface ActInput {
  id: string;
  // Idle seconds (body-idle.ts idleSeconds).
  t: number;
  rest: RestSkeleton;
  measures: SkeletonMeasures;
  place: RestPlace;
  // Who sits beside, when someone does (place.mate), and who is talking now.
  mateId?: string | undefined;
  talking?: boolean | undefined;
  mateTalking?: boolean | undefined;
  speech?: SpeechPose | undefined;
  listening?: number | undefined;
  // A sip, a nod or a thing changing hands, over whatever else they do (mind-gestures.ts).
  gesture?: PosedGesture | undefined;
  // Where the lips of the drawn character are, from the head joint (drawn-mouth.ts).
  mouth?: Triple | undefined;
}
export interface Acting { pose: BodyPose; solved: SolvedPose; props: readonly Prop[]; key: string }

// A segment of a seeded timeline: slots `most` seconds long, each starting at a seeded moment in its first
// `most - least` seconds.
function segment(t: number, least: number, most: number, seed: number): { n: number; start: number } {
  const at = (n: number): number => n * most + slotUnit(seed, n) * (most - least), slot = Math.floor(t / most);
  return at(slot) <= t ? { n: slot, start: at(slot) } : { n: slot - 1, start: at(slot - 1) };
}
const pick = <K extends string>(weights: readonly (readonly [K, number])[], u: number): K => {
  const total = weights.reduce((s, [, w]) => s + w, 0);
  let roll = u * total;
  for (const [key, w] of weights) if ((roll -= w) < 0) return key;
  return weights[weights.length - 1]![0];
};

const sofaWeights = (place: RestPlace): (readonly [SofaKey, number])[] => [
  ["settled", 5], ["back", 3], ["slouch", 1], ["listen", 4], ["phone", 1.5],
  ...(place.armrest ? [["armrest", 2] as const] : []),
  ...(!place.mate && place.armrest && (place.arm ?? 0) >= .3 ? [["tuck", 1.5] as const] : []),
  ...(!place.mate && place.armrest && (place.arm ?? 0) >= .42 ? [["lie", 1] as const] : []),
];
const chairWeights: readonly (readonly [ChairKey, number])[] = [["settled", 3], ["cross", 2], ["back", 2]];
const transitWeights: readonly (readonly [TransitKey, number])[] = [["settled", 3], ["window", 3], ["phone", 2], ["folded", 2]];
const tableWeights: readonly (readonly [ChairKey, number])[] = [...chairWeights, ["elbows", 2]];

interface Key { name: string; start: number; build(): HeldPose }

// The held pose at `t` and when it began.
function keyAt(input: ActInput, t: number): Key {
  const { id, rest, place, mateId } = input, seed = liveNoise(id, "body-acting"), v = liveNoise(id, "body-acting-side");
  if (place.kind === "bed") return { name: "bed", start: -Infinity, build: () => bedPose(0, rest) };
  // Something in hand at home (home-poses.ts) holds while it lasts.
  const doing = place.act && homeActPose(place.act, rest, place, v);
  if (doing && place.act) return { name: place.act, start: -Infinity, build: () => doing };
  if (place.kind === "stand") return { name: "standing", start: -Infinity, build: () => standing(rest) };
  if (place.kind === "stove") return { name: "counter", start: -Infinity, build: () => counterPose(rest, v, place.top, place.front) };
  if (place.kind === "table" || place.kind === "desk") {
    const work = place.kind === "desk" ? "type" : "eat", s = segment(t, 25, 70, seed);
    const name = place.act !== "sit" && slotUnit(seed + .3, s.n) < .7 ? work : pick(tableWeights, slotUnit(seed + .4, s.n));
    return { name, start: s.start, build: () => chairPose(name as ChairKey, rest, v, place.top) };
  }
  if (place.kind === "chair") {
    const s = segment(t, 40, 100, seed), name = pick(chairWeights, slotUnit(seed + .4, s.n));
    const held = place.step !== undefined && (name === "cross" || name === "back") ? "settled" : name;
    return { name: held, start: s.start, build: () => chairPose(held, rest, v, undefined, place.step) };
  }
  if (place.kind === "transit") {
    const s = segment(t, 35, 90, seed), name = pick(transitWeights, slotUnit(seed + .4, s.n));
    return { name, start: s.start, build: () => transitPose(name, rest, v, place.armrest ?? 1) };
  }
  // A sofa: when two share it, their shared timeline says when they are together and in what.
  let since = -Infinity;
  if (place.mate && mateId) {
    const pair = [id, mateId].sort().join("+"), ps = liveNoise(pair, "body-pair"), s = segment(t, 50, 140, ps);
    since = s.start;
    if (slotUnit(ps + .2, s.n) < .16 && place.mate.gap < .78) {
      const name = "hold", first = (slotUnit(ps + .4, s.n) < .5) === (id < mateId);
      const role: 0 | 1 = first ? 0 : 1;
      return { name: `${name}/${role}`, start: s.start, build: () => pairPose(name, role, rest, place, v) };
    }
  }
  const s = segment(t, 35, 95, seed), name = pick(sofaWeights(place), slotUnit(seed + .4, s.n));
  return { name, start: Math.max(s.start, since), build: () => sofaPose(name, rest, place, v) };
}

const lerp = (a: readonly number[], b: readonly number[], k: number): Vec3 => [a[0]! + (b[0]! - a[0]!) * k, a[1]! + (b[1]! - a[1]!) * k, a[2]! + (b[2]! - a[2]!) * k];
const lerpGoal = (a: LimbGoal, b: LimbGoal, k: number): LimbGoal =>
  ({ at: lerp(a.at, b.at, k), pole: lerp(a.pole, b.pole, k), turn: lerp(a.turn ?? [0, 0, 0], b.turn ?? [0, 0, 0], k) });

/** A held pose with its hands placed on the posed body: a hand on a thigh lies on that thigh where the legs now are. */
export function resolveHands(rest: RestSkeleton, held: HeldPose): BodyPose {
  const legs = solvePose(rest, { ...held, hands: [{ at: [0, 0, 0], pole: [-1, 0, 0] }, { at: [0, 0, 0], pole: [-1, 0, 0] }] });
  const place = (goal: HandGoal, i: number): LimbGoal => {
    if ("at" in goal) return goal;
    if ("on" in goal) {
      const b = goal.on === "head" ? bone.head : bone.chest, r = legs.turn[b]!, o = goal.offset, pivot = legs.at[b]!;
      const at: Vec3 = [pivot[0] + r[0] * o[0] + r[1] * o[1] + r[2] * o[2], pivot[1] + r[3] * o[0] + r[4] * o[1] + r[5] * o[2], pivot[2] + r[6] * o[0] + r[7] * o[1] + r[8] * o[2]];
      return { at, pole: goal.pole, ...(goal.turn && { turn: goal.turn }) };
    }
    const hip = legs.at[bone.thigh[goal.thigh]!]!, knee = legs.at[bone.shin[goal.thigh]!]!, s = i ? 1 : -1;
    const on = lerp(hip, knee, goal.u);
    // The wrist lies over the thigh's top, a little to the hand's own side, palm down.
    return { at: [on[0] - .02, on[1] + .06 + (goal.lift ?? 0), on[2] + s * .012 + (goal.across ?? 0)], pole: [-.3, -1, s * .5], turn: goal.turn ?? [0, 0, -s * .15] };
  };
  return { ...held, hands: [place(held.hands[0], 0), place(held.hands[1], 1)] };
}

function blend(a: BodyPose, b: BodyPose, k: number): BodyPose {
  return { root: lerp(a.root, b.root, k), pelvis: lerp(a.pelvis, b.pelvis, k), chest: lerp(a.chest, b.chest, k), head: lerp(a.head, b.head, k),
    hands: [lerpGoal(a.hands[0], b.hands[0], k), lerpGoal(a.hands[1], b.hands[1], k)],
    feet: [lerpGoal(a.feet[0], b.feet[0], k), lerpGoal(a.feet[1], b.feet[1], k)], lean: (a.lean ?? 0) + ((b.lean ?? 0) - (a.lean ?? 0)) * k,
    ...((a.place ?? b.place) && { place: lerp(a.place ?? b.place!, b.place ?? a.place!, k) }) };
}

// From one hand goal to another along an arc bowed by `bow`, so a hand on its way up passes in front of the body, never
// through the shoulder.
const arc = (from: readonly number[], to: readonly number[], k: number, bow: readonly number[]): Vec3 => {
  const line = lerp(from, to, k), b = Math.sin(Math.PI * Math.max(0, Math.min(1, k)));
  return [line[0] + bow[0]! * b, line[1] + bow[1]! * b, line[2] + bow[2]! * b];
};

// Small motion over a held pose: breath, weight, gaze, talk, habits and fidgets.
function layer(input: ActInput, p: BodyPose, key: string): BodyPose {
  const { t, id, place, talking, mateTalking, rest } = input, chest = chestFrame(rest, p), along = turned(rest, p), seed = liveNoise(id, "body-idle"), s2 = liveNoise(id, "body-acting-fine");
  const out: BodyPose = { ...p, root: [...p.root], pelvis: [...p.pelvis], chest: [...p.chest], head: [...p.head],
    hands: [{ ...p.hands[0], at: [...p.hands[0].at] }, { ...p.hands[1], at: [...p.hands[1].at] }],
    feet: [{ ...p.feet[0], at: [...p.feet[0].at], turn: [...(p.feet[0].turn ?? [0, 0, 0])] }, { ...p.feet[1], at: [...p.feet[1].at], turn: [...(p.feet[1].turn ?? [0, 0, 0])] }] };
  const breath = swing(t, .25 + .05 * seed, seed, .15, .4);
  const asleep = place.kind === "bed";
  out.chest[0] += breath * (asleep ? .02 : .014);
  out.root[1] += breath * .002;
  out.head[0] -= breath * .01;
  if (asleep) {
    // Turning over now and then in the night.
    const turned = springHold(t, [90, 300], .25, s2 + 9, .4, -1, 1, .9);
    const b = bedPose(turned, input.rest);
    out.pelvis = b.pelvis; out.chest = [b.chest[0] + breath * .02, b.chest[1], b.chest[2]]; out.head = b.head;
    return out;
  }
  // Weight shifts on the seat or between the feet.
  const shift = springHold(t, [5, 15], 2.2, s2 + 1, .3);
  out.pelvis[1] += .03 * shift;
  // Rolled onto one sit bone, the other side lifts: the hips rise by what the roll would sink them.
  if (place.kind !== "stove" && place.kind !== "stand") out.root[1] += .004 * Math.abs(shift);
  out.root[2] += .008 * shift;
  // Gaze: places it springs between, toward the partner while they talk, back to the phone or the work.
  const busy = key === "phone" || key === "eat" || key === "type" || key === "counter" || !!place.act && place.act !== "sit";
  const m = place.mate?.side ?? 0, toward = -m * (place.kind === "sofa" ? .75 : .2);
  const look = springHold(t, [2.2, 6.5], 8, s2 + 2, .45, -.45, .45), nod = springHold(t, [3, 8], 7, s2 + 3, .5, -.15, .15);
  const attention = input.speech?.attention ?? (talking ? 1 : 0), listening = input.listening ?? (mateTalking ? 1 : 0);
  const heed = m ? Math.max(.74 * listening, .55 * attention, .25 * Math.max(0, pulse(t, [9, 26], 4, s2 + 4))) : 0;
  const glance = busy ? .25 : 1;
  out.head[2] += (look * glance) * (1 - heed) + toward * heed;
  out.head[0] += nod * glance;
  // Talking: the free hand comes up and moves on the words, the head bobs a little.
  if (talking && !busy) {
    const side = place.armrest ? -place.armrest : s2 < .5 ? -1 : 1, hand = out.hands[side < 0 ? 0 : 1];
    const amount = input.speech?.gesture ?? .5 + .45 * Math.sin(t * 3 + s2);
    const nod = input.speech?.nod ?? .5 * Math.sin(3 * t + s2);
    hand.at[0] += .045 * amount;
    hand.at[1] += .067 * amount;
    hand.at[2] += side * .017 * amount;
    hand.turn = lerp(hand.turn ?? [0, 0, 0], [.12, -side * .32, -side * .16], amount);
    out.head[0] -= .038 * nod;
    out.chest[0] -= .021 * amount;
  }
  // Habits now and then: a stretch, a hand to the face, the chin on a hand.
  const now = busy || talking || place.kind === "sofa" || place.kind === "transit" ? null : habit(t, [40, 120], [{ weight: 1, lasts: 5.5 }, { weight: 2, lasts: 4.5 }, { weight: 1, lasts: 4.5 }], s2 + 7);
  if (now) {
    const on = envelope(now.phase, .33), lead = (s2 < .5 ? 1 : 0) as 0 | 1, s = lead ? 1 : -1;
    if (now.index === 0) {
      for (const i of [0, 1] as const) {
        const si = i ? 1 : -1, g = out.hands[i];
        g.at = arc(g.at, chest([-.02, .55, si * .12]), on, along([.16, 0, si * .06])); g.pole = lerp(g.pole, along([0, 0, si]), on);
      }
      out.chest[0] += .12 * on; out.head[0] += .25 * on;
    } else {
      const g = out.hands[lead], face = chest(now.index === 1 ? [.1, .27, s * .05] : [.13, .21, s * .02]);
      g.at = arc(g.at, face, on, along([.12, 0, s * .04])); g.pole = lerp(g.pole, along([-.2, -1, s]), on);
      out.head[0] -= .08 * on;
    }
  }
  // A foot that taps in bouts.
  const tap = pulse(t, [20, 70], 7, s2 + 8);
  if (tap > 0 && place.kind !== "stove" && place.kind !== "stand") {
    const f = out.feet[s2 < .5 ? 0 : 1];
    f.turn = [(f.turn?.[0] ?? 0) + .18 * tap * Math.max(0, beat(t, 2.4)), f.turn?.[1] ?? 0, f.turn?.[2] ?? 0];
  }
  // Busy hands: timed cooking stages at the stove, forking food to the mouth, typing.
  if (key === "counter") {
    const left = out.hands[0], right = out.hands[1];
    const phase = ((t + s2 * 37) % 48);
    if (phase < 14) {
      // Stage 0: steady pan handle with left hand, stir pot steadily with right hand.
      const a = t * 2 * Math.PI * .55;
      right.at = [right.at[0] + .024 * Math.cos(a), right.at[1] + .01 * Math.sin(a * 2), right.at[2] + .024 * Math.sin(a)];
      left.at = [left.at[0] + .006 * Math.sin(a), left.at[1], left.at[2]];
    } else if (phase < 24) {
      // Stage 1: prep/season beside the burner — left hand reaches counter side, right hand sprinkles/chops above pot.
      const k = Math.sin(((phase - 14) / 10) * Math.PI), chop = Math.max(0, Math.sin(t * 2 * Math.PI * 2.1));
      left.at = [left.at[0] + .02 * k, left.at[1] - .06 * k, left.at[2] - .09 * k];
      right.at = [right.at[0] - .02 * k, right.at[1] + (.08 + .045 * chop) * k, right.at[2] - .04 * k];
      out.head[2] -= .14 * k;
    } else if (phase < 34) {
      // Stage 2: simmer check and taste — lift spoon toward mouth, pause and nod, then lower back.
      const k = Math.sin(((phase - 24) / 10) * Math.PI);
      const taste = chest([.14, .22, .03]);
      right.at = lerp(right.at, taste, k);
      left.at = [left.at[0] - .03 * k, left.at[1] - .05 * k, left.at[2] - .04 * k];
      out.head[0] += .16 * k;
    } else {
      // Stage 3: sauté/adjust pan handle and turn food before serving.
      const k = Math.sin(((phase - 34) / 14) * Math.PI), toss = Math.sin(t * 2 * Math.PI * .9);
      left.at = [left.at[0] - .025 * toss * k, left.at[1] + .018 * Math.abs(toss) * k, left.at[2] + .015 * k];
      right.at = [right.at[0] + .035 * Math.cos(t * 2.8) * k, right.at[1] + .03 * Math.abs(toss) * k, right.at[2] + .03 * Math.sin(t * 2.8) * k];
      out.head[2] += .12 * k;
    }
  } else if (key === "eat") {
    // Bites with the fork hand.
    const bite = pulse(t, [5, 11], 2.4, s2 + 10), g = out.hands[1];
    g.pole = lerp(g.pole, along([.5, -1, .3]), bite);
    out.head[0] -= .25 * bite;
    if (out.place) forkWay(out, rest, out.place, input.mouth, bite);
  } else if (key === "type") {
    for (const i of [0, 1] as const) out.hands[i].at[1] += .006 * Math.max(0, beat(t, 3.1 + i * .7, s2 + i));
  } else homeActMotion(key, t, out, s2, chest);
  return out;
}

// Rest points posed through the skin.
function posed({ rest, measures }: ActInput, solved: SolvedPose, points: readonly Vec3[]): Vec3[] {
  const matrices = skinMatrices(rest, solved);
  return points.map((p) => { const [a, b, w] = boneOf(p, rest, measures); return skinPoint(p, a, b + Math.min(.995, w), matrices); });
}
// The lowest of the points a seated model sits on, posed.
const hipsLow = (input: ActInput, solved: SolvedPose): number =>
  input.rest.sitsOn.length ? Math.min(...posed(input, solved, input.rest.sitsOn).map((p) => p[1])) : Infinity;
// How far back the back reaches, from the low back to the shoulder blades.
const backPoints = (rest: RestSkeleton): Vec3[] => [.5, .58, .66, .72].map((y): Vec3 => [-.095, y + rest.joints[bone.pelvis]![1] - .42, 0]);
const backMost = (input: ActInput, solved: SolvedPose): number => Math.min(...posed(input, solved, backPoints(input.rest)).map((p) => p[0]));

/** The held pose at idle second `t` and its change springing in, with the fine motion on top. */
function moving(input: ActInput): { key: Key; held: HeldPose; pose: BodyPose } {
  const key = keyAt(input, input.t), held = key.build(), here = resolveHands(input.rest, held);
  let pose = here;
  const since = input.t - key.start;
  if (since < 10) {
    const before = keyAt(input, key.start - 1e-3);
    if (before.name !== key.name) {
      // A big change (lying down, getting up) takes longer than shifting a hand.
      const from = resolveHands(input.rest, before.build()), goals = (p: BodyPose): Vec3[] => [p.root, ...p.hands.map((g) => g.at), ...p.feet.map((g) => g.at)];
      const far = Math.max(...goals(from).map((a, i) => Math.hypot(...a.map((v, k) => v - goals(here)[i]![k]!))));
      pose = blend(from, here, springStep(since, 2.6 * Math.min(1, .3 / Math.max(far, 1e-3)), .72));
    }
  }
  return { key, held, pose: layer(input, pose, key.name.split("/")[0]!) };
}

/** The pose of a person at rest at idle second `t`, solved, every joint placed. On the way from one act to the next it is
 * between the two, by how much of the way is done and nothing else. */
export function act(input: ActInput): Acting {
  const { shift } = input.place, now = moving(input), was = shift && moving({ ...input, place: { ...input.place, act: shift.from } });
  let final = was ? blend(was.pose, now.pose, smooth(0, 1, shift.done)) : now.pose;
  let solved = solvePose(input.rest, final);
  // Settled back, the back meets the backrest: the hips slide back (or forward) until it touches, never into it, and
  // never so far that the knees sink behind the cushion's edge; on a seat too deep for that, the back reclines the rest.
  const { back, front } = input.place, lean = final.lean ?? 0;
  if (back !== undefined && lean > 0) {
    const j = input.rest.joints, knee = j[bone.shin[0]!]![0] - j[bone.pelvis]![0];
    const reach = -back - backMost(input, solved), x = Math.max(-back + .1, front === undefined ? -Infinity : front + .015 - knee,
      final.root[0] + Math.max(-.16, Math.min(.06, reach)) * lean);
    if (Math.abs(x - final.root[0]) > 1e-4) solved = solvePose(input.rest, final = { ...final, root: [x, final.root[1], final.root[2]] });
    const left = backMost(input, solved) + back;
    if (left > .01) {
      const tilt = Math.min(.3, Math.asin(Math.min(1, left / .32))) * lean;
      solved = solvePose(input.rest, final = { ...final, pelvis: [final.pelvis[0] + tilt, final.pelvis[1], final.pelvis[2]],
        head: [final.head[0] - tilt * .7, final.head[1], final.head[2]] });
    }
  }
  const sip = input.place.act === "flask" && !input.gesture ? flaskSip(input.t, liveNoise(input.id, "body-acting-fine"), SIP_LASTS) : undefined;
  const gesture = sip === undefined ? input.gesture : { act: "drink" as const, t: sip };
  if (gesture && input.place.kind !== "bed") {
    const { act: move, t: since, yaw } = gesture;
    if (isAside(move)) asidePose(final, input.rest, move, since, input.mouth, yaw);
    else gesturePose(final, input.rest, gesture, input.mouth);
    solved = solvePose(input.rest, final);
  }
  // The hips never sink into the seat, not even halfway from lying down to sitting up: what would sink lifts.
  const sunk = input.rest.seat - .02 - hipsLow(input, solved);
  if (sunk > 0) solved = solvePose(input.rest, { ...final, root: [final.root[0], final.root[1] + sunk, final.root[2]] });
  const { held, key } = was && shift.done < .5 ? was : now, props = held.props ?? [];
  return { pose: final, solved, props: gesture ? gestureProps(props, gesture) : props, key: key.name };
}
