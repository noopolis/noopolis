import { afterEach, expect, it } from "vitest";
import { act, type ActInput } from "./body-acting.ts";
import { bone, restSkeleton, type SkeletonMeasures } from "./body-skeleton.ts";
import type { PosedGesture } from "./gesture-pose.ts";
import { clearMindGestures, mindGesture, noteMindGesture } from "./mind-gestures.ts";
import type { RestPlace } from "./rest-poses.ts";

const m: SkeletonMeasures = { armZ: .1814, legZ: .0598, tune: .1434, legR: .048 };
const seated = restSkeleton("seated", m, .08), standing = restSkeleton("standing", m);
const at = (gesture: PosedGesture | undefined, place: RestPlace, t = 50) => {
  const input: ActInput = { id: "mara", t, rest: place.kind === "stand" ? standing : seated, measures: m, place, gesture };
  return act(input);
};
const hand = (gesture: PosedGesture | undefined, place: RestPlace) => at(gesture, place).solved.at[bone.hand[1]!]!;
const gap = (a: readonly number[], b: readonly number[]) => Math.hypot(...a.map((v, i) => v - b[i]!));
const places: RestPlace[] = [{ kind: "stand" }, { kind: "sofa", armrest: 1 }, { kind: "table", top: .26, act: "eat" }, { kind: "chair" }];
afterEach(() => clearMindGestures());

it("a sip brings the cup to the mouth from any place, and the hand back without a jump", () => {
  for (const place of places) {
    const mouth = (() => { const { at: joints } = at({ act: "drink", t: 2.1 }, place).solved; return joints[bone.head]!; })();
    const lips = hand({ act: "drink", t: 2.1 }, place);
    expect(gap(lips, mouth), place.kind).toBeLessThan(.2);
    expect(lips[0], place.kind).toBeGreaterThan(mouth[0]);
    expect(at({ act: "drink", t: 2.1 }, place).props).toContain("cup");
    expect(at({ act: "drink", t: 2.1 }, place).props).not.toContain("fork");
    let last = hand(undefined, place);
    for (let t = 0; t <= 6; t += 1 / 30) { const now = hand({ act: "drink", t }, place); expect(gap(now, last), `${place.kind} at ${t}`).toBeLessThan(.05); last = now; }
    expect(gap(last, hand(undefined, place)), place.kind).toBeLessThan(.02);
  }
});

it("who gives and who takes reach the same way out at the same moment, turned to the other", () => {
  const give = hand({ act: "give", t: 2 }, { kind: "stand" }), take = hand({ act: "take", t: .75 }, { kind: "stand" });
  expect(gap(give, take)).toBeLessThan(.02);
  expect(give[0] - hand(undefined, { kind: "stand" })[0]).toBeGreaterThan(.12);
  // Somebody to the right is reached to the right.
  expect(hand({ act: "give", t: 2, yaw: -.9 }, { kind: "stand" })[2]).toBeGreaterThan(give[2] + .06);
});

it("nobody eats because they sit at a table, and who eats does", () => {
  const keys = (act_: "sit" | "eat") => new Set(Array.from({ length: 80 }, (_, i) => at(undefined, { kind: "table", top: .26, act: act_ }, i * 31).key));
  expect([...keys("eat")]).toEqual(["eat"]);
  expect(keys("sit").has("eat")).toBe(false);
  expect(keys("sit").size).toBeGreaterThan(1);
});

it("a thing stays held out until the other one takes it, and not for ever", () => {
  noteMindGesture("ana", "give", 100, "ben");
  expect(mindGesture("ana", 104)).toMatchObject({ act: "give", other: "ben" });
  expect(mindGesture("ana", 104)?.gone).toBeUndefined();
  noteMindGesture("ben", "take", 105, "ana");
  expect(mindGesture("ana", 105.5)?.gone).toBeUndefined();
  expect(mindGesture("ana", 106.2)?.gone).toBeCloseTo(.45);
  expect(mindGesture("ana", 107)).toBeUndefined();
  noteMindGesture("ana", "give", 200, "ben");
  expect(mindGesture("ana", 230)).toBeUndefined();
});

it("a gesture belongs to its moment and its speed: none before it, slower at 10x, none at 60x", () => {
  noteMindGesture("ana", "drink", 100);
  expect(mindGesture("ana", 99.5)).toBeUndefined();
  expect(mindGesture("ana", 102)?.t).toBeCloseTo(2);
  expect(mindGesture("ana", 104, 1, .1)!.t).toBeLessThan(2);
  expect(mindGesture("ana", 102, 1, 1 / 60)).toBeUndefined();
});
