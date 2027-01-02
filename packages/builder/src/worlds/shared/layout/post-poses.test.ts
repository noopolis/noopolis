import { expect, it } from "vitest";
import { act } from "./body-acting.ts";
import { bone, restSkeleton, type SkeletonMeasures } from "./body-skeleton.ts";
import type { HomeAct } from "./home-acts.ts";
import type { RestPlace } from "./rest-poses.ts";

const m: SkeletonMeasures = { armZ: .1814, legZ: .0598, tune: .1434, legR: .048 };
const seated = restSkeleton("seated", m, .08), standing = restSkeleton("standing", m);
const at = (place: RestPlace, t: number, id = "nico") => act({ id, t, rest: place.kind === "stand" ? standing : seated, measures: m, place });
const joint = (place: RestPlace, t: number, b: number, id?: string) => at(place, t, id).solved.at[b]!;
const gap = (a: readonly number[], b: readonly number[]) => Math.hypot(...a.map((v, i) => v - b[i]!));
const stand = (kind: HomeAct): RestPlace => ({ kind: "stand", act: kind, top: .62, front: .15 }), chair = (kind: HomeAct, look?: number): RestPlace => ({ kind: "chair", act: kind, look });

it("puts both hands on the counter", () => {
  for (const id of ["nico", "elena", "mara"]) for (const side of [0, 1] as const) {
    const hand = joint(stand("till"), 50, bone.hand[side]!, id);
    expect(hand[1]).toBeGreaterThan(.62);
    expect(hand[1]).toBeLessThan(.69);
    expect(hand[0]).toBeGreaterThan(.15);
  }
});

it("turns the head of somebody on a chair to the street", () => {
  const yaw = (look?: number) => at(chair("street", look), 50).pose.head[2];
  expect(yaw(1) - yaw()).toBeCloseTo(.6);
  expect(yaw(-3) - yaw()).toBeCloseTo(-.72);
});

it("keeps the own flask in the hand and lifts it to the lips now and then, without a jump", () => {
  for (const place of [stand("flask"), chair("flask")]) {
    let last = joint(place, 0, bone.hand[1]!), near = 0, step = 0;
    for (let t = 0; t < 90; t += 1 / 30) {
      const { solved, props } = at(place, t), hand = solved.at[bone.hand[1]!]!;
      expect(props).toEqual(["flask"]);
      if (gap(hand, solved.at[bone.head]!) < .2) near++;
      step = Math.max(step, gap(hand, last)); last = hand;
    }
    expect(near / 30, place.kind).toBeGreaterThan(3);
    expect(near / 30, place.kind).toBeLessThan(30);
    expect(step, place.kind).toBeLessThan(.06);
  }
});
