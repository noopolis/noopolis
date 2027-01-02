import { expect, test } from "vitest";
import { personalChoice } from "./personal-choice.ts";
import { stepFor } from "./personal-life-acts.ts";
import { checkedLife, lifeProfile } from "./personal-life-record.ts";
import { societyFixture as home } from "./personal-life-fixture.ts";
import type { Option } from "./personal-types.ts";

test("work that no list knows is an option with its own words, its place and a time", () => {
  const { life, profile, own } = home("Polish the brass compass."), step = stepFor(profile, life, life.aims[0]!, () => .5);
  expect(step).toMatchObject({ label: "polish the brass compass", seconds: expect.any(Number) });
  const [act] = own();
  expect(act?.verb === "use" ? act.session : act?.params).toMatchObject(act?.verb === "use" ? { action: "polish the brass compass", open: true } : { to: "living room" });
});
test("the reason and the worry never show in the act or in the choice", () => {
  const h = home("Sew the grey coat because the debt frightens me.");
  const text = JSON.stringify(h.facts());
  expect(text).toContain("aim-1");
  expect(text).not.toContain("debt");
  expect(JSON.stringify(h.life)).not.toContain("debt");
});
test("an aim with a person starts only where that person is in sight", () => {
  const near = home("Cheer up Sam.").own(), far = home("Cheer up Sam.", undefined, false).own();
  expect(near.some(o => o.session?.with === "Sam")).toBe(true);
  expect(far.some(o => o.session?.with)).toBe(false);
  expect(far.every(o => o.verb === "go")).toBe(true);
  expect(far.length).toBeGreaterThan(0);
});
test("nothing in one life depends on what another person wants", () => {
  const one = home("Polish the brass compass.", "Sort the buttons."), two = home("Polish the brass compass.", "Hide the compass from Alex.");
  expect(two.life).toEqual(one.life);
  expect(two.facts()).toEqual(one.facts());
});
test("somebody who keeps away does not start a talk, with busy hands either", () => {
  const score = (goal: string) => {
    const h = home(goal), f = h.facts(), speech: Option = { verb: "say", params: { to: "@sam" }, drive: "company", goal: "ask", finish: true, speech: { act: "ask", listener: "Sam", topic: "wellbeing" } };
    return personalChoice({ ...f, legal: [speech, { verb: "wait", params: { for: "a while" }, drive: "comfort", goal: "pause", finish: true }] }, 1, { mode: "plain" }).ranked.find(r => r.option.verb === "say")!.score;
  };
  expect(score("Keep away from Sam.")).toBeLessThan(score("Polish the brass compass.") - 5);
});
test("a saved record is used as it is, and a changed or foreign one is refused", () => {
  const { life, profile } = home("Polish the brass compass.");
  expect(checkedLife(JSON.parse(JSON.stringify({ ...life, tick: 0, kind: "personal-life" })), profile)).toEqual(life);
  expect(() => checkedLife({ ...life, aims: [] }, profile)).toThrow("changed");
  expect(() => checkedLife(life, { ...profile, goal: "Sleep." })).toThrow("another profile");
  expect(() => checkedLife(life, { ...profile, id: "Sam" })).toThrow("Not a life record");
});
test("a rest belongs to care, which knows the bed and the sofa", () => {
  const { facts } = home("Lie down because my knee hurts."), f = facts();
  expect(f.life?.known.rest).toMatchObject({ aim: "aim-1" });
  expect(f.legal.filter(o => o.goal === "rest")).toHaveLength(1);
  expect(f.legal.some(o => o.goal.startsWith("life/"))).toBe(false);
});
test("Dad is the parent of whom the design says he, and nobody is Mom and Dad at once", () => {
  const child = home("Build a boat with Dad.").a, who = (said: ("he" | "she" | undefined)[], level?: 1 | 2) =>
    lifeProfile({ ...child, ties: said.map((_, i) => ({ other: "p" + i, type: "Is parent of", inward: true as const })), pronouns: Object.fromEntries(said.flatMap((c, i) => c ? [["p" + i, c]] : [])) }, x => x, undefined, level).also;
  expect(who(["she", "he"])).toEqual({ mother: "p0", mom: "p0", mum: "p0", father: "p1", dad: "p1" });
  expect(who(["he"])).toEqual({ father: "p0", dad: "p0" });
  for (const open of [["he", "he"], [undefined, undefined], [undefined]] as const) expect(who([...open])).toEqual({});
  expect(who([undefined], 1)).toMatchObject({ mother: "p0", dad: "p0" });
});
