import { afterEach, expect, it } from "vitest";
import { act, type ActInput } from "./body-acting.ts";
import { bone, restSkeleton, type SkeletonMeasures } from "./body-skeleton.ts";
import { asideOf, ASIDES, type Aside } from "./asides.ts";
import { clearMindGestures, mindGesture, noteMindGesture } from "./mind-gestures.ts";
import type { RestPlace } from "./rest-poses.ts";

const m: SkeletonMeasures = { armZ: .1814, legZ: .0598, tune: .1434, legR: .048 }, seated = restSkeleton("seated", m, .08), standing = restSkeleton("standing", m);
const kinds = Object.keys(ASIDES) as Aside[], places: RestPlace[] = [{ kind: "sofa", armrest: 1, act: "read" }, { kind: "chair" }, { kind: "stand" }];
const solved = (place: RestPlace, move?: Aside, t = 0) => {
  const input: ActInput = { id: "mara", t: 50, rest: place.kind === "stand" ? standing : seated, measures: m, place, ...(move && { gesture: { act: move, t, yaw: .8 } }) };
  return act(input);
};
const far = (a: readonly (readonly number[])[], b: readonly (readonly number[])[]) => Math.max(...a.map((p, i) => Math.hypot(...p.map((v, k) => v - b[i]![k]!))));
afterEach(() => clearMindGestures());

// Every small act the whole version tells (personal-asides.ts).
const told = ["turn a page", "look up from the page", "shift in the seat", "stretch the legs", "reach for the remote", "lean forward", "look up from the screen",
  "put the phone down and pick it up again", "lean back", "read it over", "rub the eyes", "roll the shoulders", "look it over", "flex the fingers", "bend closer", "stir the pot",
  "lift the lid", "wipe the hands", "wipe the mouth", "put the fork down for a moment", "look into the distance", "lean on the frame", "look down the street", "pick something up",
  "straighten the back", "look around the room", "start over", "laugh to oneself", "pause for a moment", "close the eyes for a moment", "breathe out slowly", "shift the weight",
  "stop for a moment", "scratch the head", "yawn", "glance at Ben"];
it("a body has a move for every small act a person can tell", () => {
  expect(told.filter((says) => !asideOf(says))).toEqual([]);
  expect(asideOf("read")).toBeUndefined();
});

it.each(kinds)("%s moves the body a little, without a jump, and gives the pose back", (kind) => {
  for (const place of places) {
    const still = solved(place), { lasts } = ASIDES[kind], turns = (s: typeof still) => s.solved.turn[bone.head]!;
    let last = still.solved.at, most = 0;
    for (let t = 0; t <= lasts; t += 1 / 30) {
      const now = solved(place, kind, t);
      expect(far(now.solved.at, last), `${place.kind} at ${t.toFixed(2)}`).toBeLessThan(.05);
      most = Math.max(most, far(now.solved.at, still.solved.at), ...turns(now).map((v, i) => Math.abs(v - turns(still)[i]!)));
      last = now.solved.at;
      expect(now.props).toEqual(still.props);
    }
    if (kind !== "legs" || place.kind !== "stand") expect(most, place.kind).toBeGreaterThan(.008);
    expect(far(last, still.solved.at), place.kind).toBeLessThan(.01);
  }
});

it("a small act never takes the hand off a thing held out", () => {
  noteMindGesture("ana", "give", 100, "ben");
  noteMindGesture("ana", "shift", 103);
  expect(mindGesture("ana", 104)?.act).toBe("give");
  noteMindGesture("ana", "shift", 140);
  expect(mindGesture("ana", 141)?.act).toBe("shift");
  expect(mindGesture("ana", 144)).toBeUndefined();
});
