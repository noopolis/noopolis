import { expect, test } from "vitest";
import { draftLife } from "./personal-life-draft.ts";
import { againText } from "./personal-life-again.ts";
import { checkLife, unread, type SavedAim, type SavedLife } from "./personal-life-saved.ts";
import type { LifeProfile } from "./personal-life-types.ts";

const me: LifeProfile = { id: "me", name: "Ada Roth", names: { ben: "Ben", cleo: "Cleo" }, ties: [{ other: "ben", type: "Is friends with" }], also: { dad: "ben" }, story: "The roof leaks.", items: [{ label: "ladder", kind: "tool", count: 1 }], traits: ["Quiet"],
  goal: "Ben should paint the fence by half past six. Sand the door because the landlord complained. I wish it was over. Don’t sing." };
const check = (aims: unknown[], more: Partial<SavedLife> = {}, p = me) => checkLife({ form: "life-2", person: "me", by: "model", aims: aims as SavedAim[], ...more }, p);
const codes = (...aims: unknown[]) => check(aims).faults.map(f => f.code);
const sand = { quote: "Sand the door because the landlord complained", kind: "do", act: "sand the door" } as const;

test("a true entry becomes an aim that points at its own words and never holds private text", () => {
  const { life, faults } = check([sand], { worries: [{ quote: "the landlord complained", weight: 2, aim: 1 }] });
  expect(faults).toEqual([]);
  expect(life.aims).toMatchObject([{ id: "aim-1", how: "work", label: "sand the door" }]);
  expect(me.goal!.slice(life.aims[0]!.words[1], life.aims[0]!.words[2])).toBe(sand.quote);
  expect(JSON.stringify(life)).not.toContain("landlord");
});
test("words that are not there, and things that are not there, are left out and reported", () => {
  expect(codes({ ...sand, quote: "Sand the floor" })).toEqual(["quote"]);
  expect(codes({ ...sand, act: "sand the piano" })).toEqual(["invented"]);
  expect(codes({ quote: "I wish it was over", kind: "do" })).toEqual(["act"]);
  expect(codes({ quote: "I wish it was over", kind: "want", act: "stop it" })).toEqual(["act"]);
  expect(codes(sand, sand)).toEqual(["twice"]);
  expect(check([{ ...sand, quote: "gone" }, sand]).life).toMatchObject({ left: 1, aims: [{ id: "aim-2" }] });
});
test("curly and straight marks are the same words", () => {
  expect(codes({ quote: "Don't sing", kind: "refuse", act: "sing" })).toEqual([]);
});
test("another person's act is never an own act, and the person must be the one in the text", () => {
  const quote = "Ben should paint the fence by half past six";
  expect(codes({ quote, kind: "do", act: "paint the fence" })).toEqual(["doer"]);
  expect(codes({ quote, kind: "other", way: "ask" })).toEqual([]);
  expect(codes({ quote, kind: "other", way: "ask", person: { quote: "Ben", id: "cleo" } })).toEqual(["person"]);
  expect(codes({ quote, kind: "other", way: "ask", person: { quote: "Ben", id: null } })).toEqual(["person"]);
  expect(codes({ quote, kind: "other", way: "ask", person: { quote: "Ben", id: "somebody" } })).toEqual(["person"]);
  expect(codes({ quote, kind: "other", way: "ask", person: { quote: "Ben", id: "ben" } })).toEqual([]);
});
test("an hour stands in its quote, in the morning or in the evening", () => {
  const at = (time: string) => check([{ quote: "Ben should paint the fence by half past six", kind: "other", person: { quote: "Ben", id: "ben" }, when: { quote: "by half past six", at: time, before: true } }]);
  expect(at("18:30").life.aims[0]!.time).toMatchObject({ minute: 1110, before: true });
  expect(at("06:30").faults).toEqual([]);
  expect(at("19:30")).toMatchObject({ faults: [{ entry: "aims/1/when/at", code: "time", part: true }], life: { aims: [{ id: "aim-1" }] } });
});
test("a secret never shows in the act, and the aim stays without those words", () => {
  const worry = { quote: "the landlord complained", weight: 2 as const, aim: 1 }, told = { ...sand, act: "sand the door for the landlord" };
  const { life, faults } = check([told], { worries: [{ ...worry, secret: true }] });
  expect(faults).toMatchObject([{ code: "shown", part: true }]);
  expect(life.aims).toHaveLength(1);
  expect(life.aims[0]).not.toHaveProperty("label");
  expect(check([told], { worries: [worry] }).faults).toEqual([]);
});
test("a part that does not hold goes out alone", () => {
  const wish = { quote: "I wish it was over", kind: "want" }, parted = (a: object, more = {}) => { const { life, faults } = check([a], more); return [life.aims.length, life.left ?? 0, ...faults.map(f => f.entry + (f.part ? "" : " whole"))]; };
  expect(parted({ ...sand, toward: "quiet" })).toEqual([1, 0, "aims/1/toward"]);
  expect(parted({ ...wish, way: "ask" })).toEqual([1, 0, "aims/1/way"]);
  expect(parted({ ...sand, thing: "the piano" })).toEqual([1, 0, "aims/1/thing"]);
  expect(parted({ ...sand, person: { quote: "nobody here", id: null } })).toEqual([1, 0, "aims/1/person"]);
  expect(parted({ ...sand, minutes: 9000 })).toEqual([1, 0, "aims/1/minutes"]);
  const alone = check([wish], { worries: [{ quote: "The roof leaks", weight: 2, aim: 7 }] });
  expect(alone.faults).toMatchObject([{ code: "worry", part: true }]);
  expect(alone.life.worries).toHaveLength(1);
  expect(alone.life.worries[0]).not.toHaveProperty("aim");
});
test("a part of the day needs a word for it", () => {
  const p = { ...me, goal: "Sand the door after lunch. Oil the gate soon." }, when = (quote: string, text: string, act: string) => check([{ quote: text, kind: "do", act, when: { quote, part: "afternoon" } }], {}, p);
  expect(when("after lunch", "Sand the door after lunch", "sand the door")).toMatchObject({ faults: [], life: { aims: [{ time: { part: "afternoon" } }] } });
  const soon = when("soon", "Oil the gate soon", "oil the gate");
  expect(soon.faults).toMatchObject([{ entry: "aims/1/when/part", part: true }]);
  expect(soon.life.aims[0]!.time).not.toHaveProperty("part");
});
test("the same word in another form is no invention, and Ben's sister is not Ben", () => {
  const p = { ...me, goal: "Put up the shelves with Ben's sister." };
  expect(check([{ quote: "Put up the shelves with Ben's sister", kind: "with", act: "put up a shelf", person: { quote: "Ben's sister", id: null } }], {}, p).faults).toEqual([]);
});
test("the list for the second pass says what is wrong, what was lost and what nobody quoted", () => {
  const row = (aims: unknown[]) => ({ form: "life-2", person: "me", by: "model", aims });
  const text = againText(row([{ ...sand, toward: "quiet" }, { ...sand, quote: "Sand the floor" }]), me)!;
  expect(text).toContain("1. aims/1/toward: toward belongs to the kind want alone");
  expect(text).toContain("Only this part was left out");
  expect(text).toContain("2. aims/2: these words are not in the text");
  expect(text).toContain('- "I wish it was over"');
  expect(againText(row([sand]), { ...me, goal: sand.quote })).toBeUndefined();
});
test("nothing planned is a state, but not beside something to do", () => {
  const p = { ...me, goal: "No plans today. I wish it was over. Sand the door." }, nothing = "No plans today", wish = { quote: "I wish it was over", kind: "want" }, no = { quote: "Sand the door", kind: "refuse", act: "sand the door" };
  expect(check([wish, no], { nothing }, p).faults).toEqual([]);
  expect(check([wish], { nothing }, p)).toMatchObject({ faults: [], life: { free: ["goal", 0, 14] } });
  expect(check([{ quote: "Sand the door", kind: "do", act: "sand the door" }], { nothing }, p).faults.map(f => f.code)).toEqual(["nothing"]);
});
test("a reader learns which part of the goal no entry quotes", () => {
  expect(unread(me, check([sand]).life)).toEqual(["Ben should paint the fence by half past six", "I wish it was over", "Don’t sing"]);
});
test("a record of another form or person stops the run", () => {
  expect(() => checkLife({ form: "life-1", person: "me", aims: [] }, me)).toThrow("form");
  expect(() => checkLife({ form: "life-2", person: "ben", aims: [] }, me)).toThrow("not of me");
});
test("what the rules draft passes the same check, for every kind that they know", () => {
  const p = { ...me, goal: "Sand the door before noon, help Ben with the fence, get some sleep because my back hurts, keep away from Cleo, buy milk, and ring my aunt about the loan." };
  const saved = draftLife(p), { life, faults } = checkLife(JSON.parse(JSON.stringify(saved)), p);
  expect(faults).toEqual([]);
  expect(life.aims.map(a => a.how)).toEqual(["work", "see", "rest", "avoid", "work", "see"]);
});
