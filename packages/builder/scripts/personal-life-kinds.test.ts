import { expect, test } from "vitest";
import { personalChoice } from "./personal-choice.ts";
import { societyFixture } from "./personal-life-fixture.ts";
import type { Option } from "./personal-types.ts";
import type { SavedAim } from "./personal-life-saved.ts";

// Aims that the rules never find. An author or a model wrote them down.
const sam = { quote: "Sam", id: "Sam" };
const live = (goal: string, aim: Partial<SavedAim>, together = true) => societyFixture(goal, undefined, together, { aims: [{ quote: goal.replace(/\.$/, ""), kind: "want", ...aim } as SavedAim] });
const acts = (os: Option[]) => os.map(o => o.session?.action ?? o.params.to);

test("a wish for quiet leads away from people, and to a quiet seat when nobody is there", () => {
  const near = live("I wish it was quiet.", { toward: "quiet" }).own(), alone = live("I wish it was quiet.", { toward: "quiet" }, false).own();
  expect(near.every(o => o.verb === "go")).toBe(true);
  expect(near.length).toBeGreaterThan(0);
  expect(acts(alone)).toEqual(["sit quietly"]);
});
test("a wish for company leads to somebody of this home", () => {
  expect(acts(live("I wish I was not alone.", { toward: "company" }).own())).toEqual(["keep Sam company"]);
});
test("a wish that no act brings nearer is a thought that shows only as one", () => {
  const [o] = live("I wish it was over.", {}).own();
  expect(o?.session?.action).toMatch(/think|mutter|pace/);
  expect(JSON.stringify(o)).not.toContain("over");
});
test("what somebody else should do is asked, then asked again after hours, and then it is a let-down", () => {
  const h = live("Sam should fix the tap.", { kind: "other", way: "ask", person: sam }), asked = () => h.own().find(o => o.session?.action === "have a word with Sam");
  for (let n = 0; n < 3; n++) {
    const o = asked();
    expect(o?.session?.with).toBe("Sam");
    h.memory.remember(h.w, h.view, o!, h.w.seconds(), undefined, true, 60);
    h.later(o!.session!.durationSec);
    expect(asked()).toBeUndefined();
    h.later(4 * 3600);
  }
  expect(asked()).toBeUndefined();
  h.later(3 * 3600);
  expect(h.facts().life?.mind).toMatch(/^let-down/);
});
test("somebody who only waits asks nobody", () => {
  const all = acts(live("Sam should fix the tap.", { kind: "other", way: "wait", person: sam }).own());
  expect(all.some(a => /word|call/.test(a!))).toBe(false);
  expect(all).toHaveLength(1);
});
test("a refusal is not done, and who asks for it is not sought", () => {
  const h = live("I won't draw for Sam.", { kind: "refuse", act: "draw", serves: "drawing", person: sam }), f = h.facts();
  expect(f.life).toMatchObject({ refuses: ["drawing"], avoid: ["Sam"] });
  const draw: Option = { verb: "use", params: { thing: "desk", action: "draw" }, drive: "duty", goal: "drawing", finish: true };
  const score = (life: typeof f.life) => personalChoice({ ...f, legal: [draw], ...(life && { life }) }, 1, { mode: "plain" }).ranked[0]!.score;
  expect(score(f.life)).toBeLessThan(score({ ...f.life!, refuses: [] }) - 7);
});
test("a duty is put off in the morning and presses in the evening", () => {
  const want = (kind: "do" | "duty", hours: number) => { const h = live("The stairs must be swept.", { kind, act: "sweep the stairs" }); h.later(hours * 3600 + 1); return h.facts().life!.pulls[0]!.time ?? 0; };
  expect(want("duty", 0)).toBeLessThan(want("do", 0));
  expect(want("duty", 9)).toBeGreaterThan(want("do", 9));
});
test("an evening aim waits for the evening", () => {
  const h = live("Polish the boots in the evening.", { kind: "do", act: "polish the boots", when: { quote: "in the evening", part: "evening" } });
  expect(h.facts().life?.pulls).toEqual([]);
  h.later(9 * 3600);
  expect(h.facts().life?.pulls).toHaveLength(1);
});
test("somebody with nothing planned turns to the pastimes", () => {
  const h = societyFixture("No plans today.", undefined, true, { nothing: "No plans today" });
  expect(h.facts().life).toMatchObject({ free: true, pulls: [] });
});
test("somebody who guards a person of the home looks after them from time to time", () => {
  const h = live("Keep Sam away from the stove.", { kind: "keep", person: sam }), o = h.own()[0]!;
  expect(o.session).toMatchObject({ action: "keep an eye on Sam", with: "Sam" });
  h.memory.remember(h.w, h.view, o, h.w.seconds(), undefined, true, 60);
  h.later(o.session!.durationSec);
  expect(h.own()).toEqual([]);
  h.later(6 * 3600);
  expect(h.own()).toHaveLength(1);
  expect(live("Keep the strangers out of the yard.", { kind: "keep", person: { quote: "the strangers", id: null } }).own()).toEqual([]);
});
test("a whole street is not phoned, and an act for anybody waits until somebody is there", () => {
  const anyone = { quote: "the neighbours", id: null }, goal = "Greet the neighbours.";
  expect(acts(live(goal, { kind: "with", person: anyone }).own())).toEqual([]);
  expect(acts(live(goal, { kind: "with", act: "greet the neighbours", person: anyone }, false).own())).toEqual([]);
  expect(live(goal, { kind: "with", act: "greet the neighbours", person: anyone }).own()).toHaveLength(1);
  // It stays on the mind. No word and no call.
  expect(acts(live("The neighbours should be quiet.", { kind: "other", way: "ask", person: { quote: "The neighbours", id: null } }).own())).toEqual(["sit and think"]);
});
