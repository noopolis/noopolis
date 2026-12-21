import { test } from "vitest";
import assert from "node:assert/strict";
import { act, resolveHands, type ActInput } from "./body-acting.ts";
import { bakeBones, bone, boneOf, restSkeleton, skinPoint, type RestSkeleton, type SkeletonMeasures } from "./body-skeleton.ts";
import { restPose, skinMatrices, solvePose } from "./body-pose.ts";
import { chairPose, pairPose, sofaMeasures, sofaPose, type PairKey, type RestPlace, type SofaKey } from "./rest-poses.ts";

// An average man's frame (look-person-traits.ts) and its seated model's lift onto the seat.
const m: SkeletonMeasures = { armZ: .1814, legZ: .0598, tune: .1434, legR: .048 };
const dy = .08, seat = .42 - m.legR * 1.2 + dy;
const seated = restSkeleton("seated", m, dy), standing = restSkeleton("standing", m);
const sofa: RestPlace = { kind: "sofa", armrest: -1, mate: { side: 1, gap: .85 } };
const lone: RestPlace = { kind: "sofa", armrest: 1 };
const times = Array.from({ length: 240 }, (_, i) => i * 7.31 + .4);
const input = (t: number, place: RestPlace = sofa, id = "mara"): ActInput =>
  ({ id, t, rest: seated, measures: m, place, ...(place.mate && { mateId: id === "mara" ? "julian" : "mara" }) });

// Where a rest point lands in a solved pose, skinned as the painters skin it.
const posed = (rest: RestSkeleton, solved: ReturnType<typeof solvePose>, p: readonly number[]): number[] => {
  const [a, b, w] = boneOf(p, rest, m), matrices = skinMatrices(rest, solved);
  return skinPoint(p, a, b + Math.min(.995, w), matrices);
};

// The underside of the hips and thighs and the sides of the hips: what sits on the cushion.
const hipBottom = (solved: ReturnType<typeof solvePose>, rest = seated): number => Math.min(...rest.sitsOn.map((p) => posed(rest, solved, p)[1]!));

test("the rest pose skins every model point onto itself", () => {
  for (const rest of [seated, standing, restSkeleton("lying", m)]) {
    const matrices = skinMatrices(rest, solvePose(rest, restPose(rest)));
    const points = Array.from({ length: 600 }, (_, i) => [Math.sin(i * 1.7) * .3, (i % 100) / 100, Math.cos(i * 2.3) * .25]);
    const vertices = points.flatMap((p) => [...p, 0, 0, 0]), bones = bakeBones(vertices, rest, m);
    points.forEach((p, i) => {
      const q = skinPoint(p, bones[i * 2]!, bones[i * 2 + 1]!, matrices);
      for (let k = 0; k < 3; k++) assert.ok(Math.abs(q[k]! - p[k]!) < 1e-5, `${rest.kind} ${p} moved to ${q}`);
    });
  }
});

test("a resting pose is a pure function of the idle clock and the ids: any order, any history, the same pose", () => {
  const forward = times.map((t) => skinMatrices(seated, act(input(t)).solved));
  const order = times.map((t, i) => [t, i] as const).sort((a, b) => Math.sin(a[0] * 91) - Math.sin(b[0] * 91));
  for (const [t, i] of order) assert.deepEqual(skinMatrices(seated, act(input(t)).solved), forward[i], `at ${t}`);
  assert.deepEqual(act(input(9e5)).pose, act(input(9e5)).pose);
  // Two people never hold the same pose at the same moment by accident of a shared seed.
  const same = times.filter((t) => act(input(t)).key === act(input(t, { ...sofa, mate: { side: -1, gap: .85 } }, "julian")).key && !act(input(t)).key.includes("/"));
  assert.ok(same.length < times.length * .35, `${same.length} of ${times.length} moments mirror`);
});

test("held poses change over minutes and spring into place without a jump", () => {
  const keys = new Set(times.map((t) => act(input(t, lone)).key));
  assert.ok(keys.size >= 6, `only ${[...keys]}`);
  // A jump shows as a sudden change of speed: no joint's step from one frame to the next (at 30 a second) differs
  // from the step before by more than 1.2 cm (model units), however fast it moves.
  let worst = 0, at = "";
  const frames = Array.from({ length: 900 * 30 }, (_, i) => act(input(i / 30, lone)).solved.at);
  for (let i = 1; i + 1 < frames.length; i++) for (let j = 1; j < 16; j++) {
    const kick = Math.hypot(...[0, 1, 2].map((k) => frames[i + 1]![j]![k]! - 2 * frames[i]![j]![k]! + frames[i - 1]![j]![k]!));
    if (kick > worst) { worst = kick; at = `joint ${j} at ${(i / 30).toFixed(2)}`; }
  }
  assert.ok(worst < .012, `${at} jumped ${worst}`);
  assert.equal(seated.seat, seat);
});

test("the hips stay on the seat and inside its cushion in every pose, over a long evening", () => {
  for (const place of [sofa, lone, { kind: "chair" } as RestPlace, { kind: "table" } as RestPlace]) {
    for (let t = 0; t < 4000; t += 3.7) {
      const { solved, key } = act(input(t, place));
      const low = hipBottom(solved), pelvis = solved.at[bone.pelvis]!;
      assert.ok(low > seat - .035 && low < seat + .05, `${place.kind} ${key} at ${t}: hips ${low.toFixed(3)} over a seat at ${seat.toFixed(3)}`);
      assert.ok(Math.abs(pelvis[0]) < .25 && Math.abs(pelvis[2]) < .4, `${place.kind} ${key} at ${t}: hips off the cushion at ${pelvis}`);
    }
  }
});

test("hands reach their contacts: a thigh, a knee, a partner, the armrest", () => {
  const keys: SofaKey[] = ["settled", "back", "slouch", "armrest", "cross", "figure", "tuck", "curl", "lie", "phone"];
  const pairs: PairKey[] = ["lean", "hold", "feet", "lap"];
  const held = [...keys.flatMap((k) => [sofaPose(k, seated, lone, .2), sofaPose(k, seated, lone, .8)]),
    ...pairs.flatMap((k) => [pairPose(k, 0, seated, sofa, .3), pairPose(k, 1, seated, sofa, .6)]),
    chairPose("eat", seated, .4), chairPose("type", seated, .7), chairPose("cross", seated, .2)];
  for (const pose of held) {
    const resolved = resolveHands(seated, pose), solved = solvePose(seated, resolved);
    for (const i of [0, 1] as const) {
      const goal = resolved.hands[i].at, wrist = solved.at[bone.hand[i]!]!, miss = Math.hypot(...goal.map((v, k) => v - wrist[k]!));
      assert.ok(miss < .012, `hand ${i} misses its goal by ${miss.toFixed(3)} in ${JSON.stringify(pose.hands[i])}`);
      const contact = pose.hands[i];
      if ("thigh" in contact) {
        // On the thigh it names: over the line from hip to knee, a hand's thickness above it.
        const hip = solved.at[bone.thigh[contact.thigh]!]!, knee = solved.at[bone.shin[contact.thigh]!]!;
        const d = knee.map((v, k) => v - hip[k]!), u = Math.max(0, Math.min(1, d.reduce((s, v, k) => s + v * (wrist[k]! - hip[k]!), 0) / d.reduce((s, v) => s + v * v, 0)));
        const gap = Math.hypot(...wrist.map((v, k) => v - hip[k]! - d[k]! * u));
        assert.ok(gap > .03 && gap < .1, `hand ${i} is ${gap.toFixed(3)} from its thigh`);
      }
    }
    for (const i of [0, 1] as const) {
      const goal = resolved.feet[i].at, ankle = solved.at[bone.foot[i]!]!, miss = Math.hypot(...goal.map((v, k) => v - ankle[k]!));
      assert.ok(miss < .012, `foot ${i} misses by ${miss.toFixed(3)}`);
    }
  }
});

test("sat back, the back meets the backrest and the knees stay at the cushion's edge", () => {
  const pelvisY = seated.joints[bone.pelvis]![1], floor = seated.joints[bone.foot[0]!]![1] + .03;
  for (const base of [sofa, lone]) {
    const place: RestPlace = { ...base, ...sofaMeasures };
    for (let t = 0; t < 4000; t += 3.7) {
      const { pose, solved, key } = act(input(t, place));
      if ((pose.lean ?? 0) < 1) continue;
      const back = Math.min(...[.5, .58, .66, .72].map((y) => posed(seated, solved, [-.095, y + pelvisY - .42, 0])[0]!));
      const gap = back + sofaMeasures.back;
      assert.ok(gap > -.005 && gap < .035, `${key} at ${t}: the back is ${gap.toFixed(3)} off the backrest`);
      const down = [0, 1].every((i) => solved.at[bone.foot[i]!]![1] < floor);
      const knee = Math.max(...[0, 1].map((i) => solved.at[bone.shin[i]!]![0]));
      if (down) assert.ok(knee > sofaMeasures.front - .025, `${key} at ${t}: knees ${knee.toFixed(3)} behind the cushion's edge`);
    }
  }
});
