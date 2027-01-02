// Two people who give and take: what one holds out is where the other one reaches.
import { expect, it } from "vitest";
import { act, bone, MEET, PERSON_MODEL_HEIGHT, restSkeleton, type RestPlace, type SkeletonMeasures } from "../layout/index.ts";
import { gesturesOf } from "./body-rest-acting.ts";

const m: SkeletonMeasures = { armZ: .1814, legZ: .0598, tune: .1434, legR: .048 };
const seated = restSkeleton("seated", m, .08), standing = restSkeleton("standing", m);
const places: RestPlace[] = [{ kind: "stand" }, { kind: "sofa", armrest: 1 }];
const gap = (a: readonly number[], b: readonly number[]) => Math.hypot(...a.map((v, i) => v - b[i]!));

/** Ana looks along x. Ben is on her left and looks the same way, or stands before her and looks at her. */
function handOver(place: RestPlace, apart: number, facing: boolean, t: number) {
  const METRE = PERSON_MODEL_HEIGHT / 1.7, there = facing ? [apart * METRE, 0] : [0, -apart * METRE], turns = [[1, 0], [facing ? -1 : 1, 0]];
  const frame = gesturesOf({ gesture: (id: string) => id === "ana" ? { act: "give", t: 3 + t, other: "ben", ...(t > MEET && { gone: t - MEET }) } : { act: "take", t, other: "ana" } },
    [{ id: "ana", at: [0, 0, 0], turn: turns[0]! }, { id: "ben", at: [there[0]!, 0, there[1]!], turn: turns[1]! }])!;
  return ["ana", "ben"].map((id, i) => {
    const acted = act({ id, t: 50, rest: place.kind === "stand" ? standing : seated, measures: m, place, gesture: frame(id, 1) }), [c] = turns[i]!;
    const hands = bone.hand.map((b) => { const [x, y, z] = acted.solved.at[b]!; return [(c! * x + i * there[0]!) / METRE, y / METRE, (c! * z + i * there[1]!) / METRE]; });
    return { hands, props: acted.props, lean: Math.hypot(acted.pose.chest[0], acted.pose.chest[1]) };
  });
}

it("the hands of two people meet, side by side on a sofa or face to face, with the arm of that side", () => {
  for (const place of places) for (const apart of [.6, .9, 1.2, 1.3]) for (const facing of place.kind === "stand" && apart < 1.3 ? [false, true] : [false]) {
    const [ana, ben] = handOver(place, apart, facing, MEET), who = `${place.kind} ${apart} m ${facing ? "face to face" : "side by side"}`;
    // Wrist to wrist. A hand is .18 m long, so two that touch are .36 m apart at most.
    expect(gap(ana!.hands[facing ? 1 : 0]!, ben!.hands[1]!), who).toBeLessThan(facing ? .36 : .2);
    expect(ana!.props, who).toContain(facing ? "thing" : "thing-left");
    expect(Math.max(ana!.lean, ben!.lean), who).toBeLessThan(.7);
    let last = handOver(place, apart, facing, 0);
    for (let t = 0; t < 2.6; t += 1 / 30) {
      const now = handOver(place, apart, facing, t);
      for (const i of [0, 1]) for (const side of [0, 1]) expect(gap(now[i]!.hands[side]!, last[i]!.hands[side]!), `${who} at ${t}`).toBeLessThan(.13);
      last = now;
    }
  }
});
