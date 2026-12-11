// How a person at rest acts over time: which held pose (rest-poses.ts) they settle into and when they change it, two
// people on one sofa sometimes together (a head on a shoulder, feet in a lap), and the fine motion on top: breath in
// the chest, weight shifts, a gaze that springs between places and turns to whoever speaks, hands that gesture while
// talking, a stretch or a hand to the face now and then, a foot that taps. A pure function of the idle clock (body-idle.ts)
// and the ids, like every idle signal, so a seek or a replay shows the same pose. Changes spring in closed form
// (idle-signals.ts springStep): a little overshoot, then still. Looks only.
import { liveNoise } from "../../core/index.ts";
import { bone, boneOf, skinPoint, type RestSkeleton, type SkeletonMeasures, type Triple } from "./body-skeleton.ts";
import { apply, euler, mul, skinMatrices, solvePose, type BodyPose, type LimbGoal, type SolvedPose } from "./body-pose.ts";
import { beat, envelope, habit, pulse, slotUnit, springHold, springStep, swing, wander } from "./idle-signals.ts";
import { homeActMotion, homeActPose } from "./home-poses.ts";
import { bedPose, chairPose, counterPose, pairPose, sofaPose, type ChairKey, type HandGoal, type HeldPose, type PairKey, type Prop,
  type RestPlace, type SofaKey } from "./rest-poses.ts";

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

const sofaWeights = (place: RestPlace): (readonly [SofaKey, number])[] => [["settled", 3], ["back", 3], ["slouch", 2], ["cross", 3], ["figure", 1.5],
  ["phone", 2.5], ["tuck", 1.5], ["curl", 1], ...(place.armrest ? [["armrest", 3] as const] : []), ...(place.mate ? [] : [["lie", 2] as const])];
const pairWeights: readonly (readonly [PairKey, number])[] = [["lean", 3], ["hold", 2], ["feet", 2], ["lap", 1]];
const chairWeights: readonly (readonly [ChairKey, number])[] = [["settled", 3], ["cross", 2], ["back", 2]];
const tableWeights: readonly (readonly [ChairKey, number])[] = [...chairWeights, ["elbows", 2]];

interface Key { name: string; start: number; build(): HeldPose }

// The held pose at `t` and when it began.
function keyAt(input: ActInput, t: number): Key {
  const { id, rest, place, mateId } = input, seed = liveNoise(id, "body-acting"), v = liveNoise(id, "body-acting-side");
  if (place.kind === "bed") return { name: "bed", start: -Infinity, build: () => bedPose(0, rest) };
  // Something in hand at home (home-poses.ts) holds while it lasts.
  const doing = place.act && homeActPose(place.act, rest, place, v);
  if (doing && place.act) return { name: place.act, start: -Infinity, build: () => doing };
  if (place.kind === "stove") return { name: "counter", start: -Infinity, build: () => counterPose(rest, v, place.top, place.front) };
  if (place.kind === "table" || place.kind === "desk") {
    const work = place.kind === "desk" ? "type" : "eat", s = segment(t, 25, 70, seed);
    const name = slotUnit(seed + .3, s.n) < .7 ? work : pick(tableWeights, slotUnit(seed + .4, s.n));
    return { name, start: s.start, build: () => chairPose(name as ChairKey, rest, v, place.top) };
  }
  if (place.kind === "chair") {
    const s = segment(t, 40, 100, seed), name = pick(chairWeights, slotUnit(seed + .4, s.n));
    return { name, start: s.start, build: () => chairPose(name, rest, v) };
  }
  // A sofa: when two share it, their shared timeline says when they are together and in what.
  let since = -Infinity;
  if (place.mate && mateId) {
    const pair = [id, mateId].sort().join("+"), ps = liveNoise(pair, "body-pair"), s = segment(t, 50, 140, ps);
    since = s.start;
    if (slotUnit(ps + .2, s.n) < .45) {
      const name = pick(pairWeights, slotUnit(ps + .3, s.n)), first = (slotUnit(ps + .4, s.n) < .5) === (id < mateId);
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

// A point and a direction given in the chest's frame of a pose, in the body's: so a stretch goes up over the head and a
// hand to the face finds the face however the body leans.
function chestFrame(rest: RestSkeleton, p: BodyPose): (offset: readonly number[]) => Vec3 {
  const j = rest.joints, pelvis = euler(p.pelvis), turn = mul(pelvis, euler(p.chest));
  const pivot = apply(pelvis, [j[bone.chest]![0] - j[bone.pelvis]![0], j[bone.chest]![1] - j[bone.pelvis]![1], j[bone.chest]![2] - j[bone.pelvis]![2]]);
  const base: Vec3 = [j[bone.pelvis]![0] + p.root[0] + pivot[0], j[bone.pelvis]![1] + p.root[1] + pivot[1], j[bone.pelvis]![2] + p.root[2] + pivot[2]];
  return (o) => { const v = apply(turn, o); return [base[0] + v[0], base[1] + v[1], base[2] + v[2]]; };
}
const turned = (rest: RestSkeleton, p: BodyPose): ((d: readonly number[]) => Vec3) => {
  const turn = mul(euler(p.pelvis), euler(p.chest));
  return (d) => apply(turn, d);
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
  out.root[1] += .004 * Math.abs(shift);
  out.root[2] += .008 * shift;
  if (place.kind === "stove") out.root[2] += .015 * shift;
  // Gaze: places it springs between, toward the partner while they talk, back to the phone or the work.
  const busy = key === "phone" || key === "eat" || key === "type" || key === "counter" || !!place.act;
  const m = place.mate?.side ?? 0, toward = -m * (place.kind === "sofa" ? .75 : .2);
  const look = springHold(t, [2.2, 6.5], 8, s2 + 2, .45, -.45, .45), nod = springHold(t, [3, 8], 7, s2 + 3, .5, -.15, .15);
  const heed = m && (mateTalking || talking) ? (mateTalking ? .95 : .6) : m ? .25 * Math.max(0, pulse(t, [9, 26], 4, s2 + 4)) : 0;
  const glance = busy ? .25 : 1;
  out.head[2] += (look * glance) * (1 - heed) + toward * heed;
  out.head[0] += nod * glance;
  // Talking: the free hand comes up and moves on the words, the head bobs a little.
  if (talking) {
    const lead = (s2 < .5 ? 0 : 1) as 0 | 1, on = .6 + .4 * Math.max(0, wander(t, .4, s2 + 5));
    // Beats on the stressed words, the hand opening outward; on emphasis the other hand joins, mirrored.
    const stress = Math.max(0, beat(t, 1.6, s2)), both = Math.max(0, wander(t, .23, s2 + 9) - .35) / .65;
    for (const [i, k] of [[lead, on], [lead ? 0 : 1, on * both]] as const) {
      const g = out.hands[i], si = i ? 1 : -1;
      g.at = lerp(g.at, chest([.25 + .06 * wander(t, .9, s2 + 6 + i), .05 + .11 * stress, si * (.14 + .05 * wander(t, .7, s2 + 11 + i))]), k);
      g.pole = lerp(g.pole, along([-.3, -1, si * .8]), k);
      g.turn = [-.6 + .45 * beat(t, 1.1, s2 + i), 0, -si * (.4 + .3 * stress)];
    }
    out.head[0] += .05 * beat(t, 1.6, s2 + .3);
    out.chest[0] -= .03 * stress;
  }
  // Habits now and then: a stretch, a hand to the face, the chin on a hand.
  const now = busy || talking ? null : habit(t, [40, 120], [{ weight: 1, lasts: 5.5 }, { weight: 2, lasts: 4.5 }, { weight: 1, lasts: 4.5 }], s2 + 7);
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
  // Busy hands: stirring at the stove, forking food to the mouth, typing.
  if (key === "counter") {
    const g = out.hands[1], a = t * 2 * Math.PI * .55;
    g.at = [g.at[0] + .03 * Math.cos(a), g.at[1] + .01 * Math.sin(a * 2), g.at[2] + .03 * Math.sin(a)];
  } else if (key === "eat") {
    // Bites with the fork hand.
    const bite = pulse(t, [5, 11], 2.4, s2 + 10), g = out.hands[1], s = 1;
    g.at = lerp(g.at, chest([.12, .3, s * .03]), bite); g.pole = lerp(g.pole, along([-.2, -1, s]), bite);
    out.head[0] -= .12 * bite;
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

/** The pose of a person at rest at idle second `t`, solved: the held pose and its change springing in, the fine motion
 * on top, every joint placed. */
export function act(input: ActInput): Acting {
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
  let final = layer(input, pose, key.name.split("/")[0]!);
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
  // The hips never sink into the seat, not even halfway from lying down to sitting up: what would sink lifts.
  const sunk = input.rest.seat - .02 - hipsLow(input, solved);
  if (sunk > 0) solved = solvePose(input.rest, { ...final, root: [final.root[0], final.root[1] + sunk, final.root[2]] });
  return { pose: final, solved, props: held.props ?? [], key: key.name };
}
