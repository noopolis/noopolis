import { expect, test } from "vitest";
import { FAMILIES, gerund, parse, render } from "./personal-talk-lines.ts";
import { hashedNear, ownClauses, wordsFor } from "./personal-talk-near.ts";
import { TALK_DEFAULT, talkMemory, type TalkOther, type TalkSelf } from "./personal-talk.ts";

const slots = { item: "mate", place: "the market", time: "09:30", doing: "drawing", words: "fix the hinge" };
const me = (more: Partial<TalkSelf> = {}): TalkSelf => ({ now: 100, manner: "casual", playful: false, sociability: .6, openness: .6, company: .6, hunger: .2, tiredness: .2, thirst: .2,
  busy: false, facts: [], clauses: [], ...more });
const partner: TalkOther = { id: "b", name: "Bea", relation: "partner", warmth: .8 };

test("every licensed wording is read back as its own line, with its slots", () => {
  const seen = new Map<string, string>();
  for (const fam of FAMILIES) for (const form of [...fam.forms, ...fam.young ?? [], ...fam.short ?? [], ...fam.child ?? []]) {
    const text = form.replace(/\{(\w+)\}/g, (_, k: keyof typeof slots) => slots[k]);
    const other = seen.get(text.toLowerCase());
    expect(other === undefined || other === fam.id, text + " is in " + other + " and " + fam.id).toBe(true);
    seen.set(text.toLowerCase(), fam.id);
    expect(parse(text[0]!.toUpperCase() + text.slice(1))?.family.id, text).toBe(fam.id);
  }
  expect(parse("So, want some mate? I just made it.")?.slots.item).toBe("mate");
  expect(parse("By the way, I'm going to the market at 09:30. And you?")).toMatchObject({ bridge: true, askBack: true, slots: { place: "the market", time: "09:30" } });
  expect(parse("Can I borrow some pencils?")).toBeUndefined();
  expect(gerund("cut cardboard")).toBe("cutting cardboard");
  expect(gerund("knit")).toBe("knitting");
});

test("two speakers word the same line in their own way, and partners use few words", () => {
  const a = render("ack", {}, { who: "ana" }), b = render("ack", {}, { who: "bruno" });
  expect(a).toHaveLength(6);
  expect(a).not.toEqual(b);
  expect(render("ask.day", {}, { close: true }).some(l => l.split(" ").length <= 3)).toBe(true);
  expect(render("offer.drink", {}, {})).toEqual([]);
});

test("a goal is said in the person's own words, part by part, and never as another person's", () => {
  const words = (goal: string, self: string, to: string) => ownClauses(goal, [self]).flatMap(c => wordsFor(c, to) ?? []);
  expect(words("Invoice the three clients who still owe him money, and back up the office computer.", "Omar", "Lis")).toEqual(["invoice the three clients who still owe me money", "back up the office computer"]);
  expect(words("Help Uma move the wardrobe, and fix Uma's lamp.", "Val", "Uma")).toEqual(["help you move the wardrobe", "fix your lamp"]);
  // The pronoun may belong to the person named before: say nothing.
  expect(words("Cheer Ines up after the cancelled concert, and cook her favourite soup.", "Tom", "Ines")).toEqual(["cheer you up after the cancelled concert"]);
  expect(words("Keep Alma's days cheerful and her drawing for Mara on track.", "Diego", "Lucia")).toEqual([]);
  expect(words("Find out what Tom is not telling her about work.", "Ines", "Tom")).toEqual([]);
  expect(words("Nothing in particular today.", "Ola", "Per")).toEqual([]);
  expect(words("Rest.", "Ray", "Kit")).toEqual([]);
});

test("nearness needs no model and gives the same number every time", () => {
  const near = hashedNear();
  expect(near("sewing a mask", "finish cotton masks for Nico and the neighbors")).toBeGreaterThan(.2);
  expect(near("reading", "bring my broken mixer back to life")).toBeLessThan(.1);
  expect(near("writing", "write a letter to a friend")).toBe(hashedNear()("writing", "write a letter to a friend"));
});

test("a fact is news to one listener once, and a changed fact is news again", () => {
  const memory = talkMemory(TALK_DEFAULT, hashedNear());
  const made = (at: number) => me({ facts: [{ id: "made/mate/" + at, kind: "made.drink", source: "done", at, proof: "I made it myself", item: "mate" }] });
  const first = memory.propose(made(60), [partner]).filter(c => c.family === "made.drink" || c.family === "offer.drink");
  expect(first.every(c => c.score > 0)).toBe(true);
  memory.said(first[0]!, first[0]!.lines[0]!, 100);
  const again = memory.propose({ ...made(60), now: 400 }, [partner]).filter(c => c.family === "made.drink" || c.family === "offer.drink");
  expect(again.every(c => c.reasons.some(r => r.fact === "already told Bea"))).toBe(true);
  const fresh = memory.propose({ ...made(3000), now: 3100 }, [partner]).filter(c => c.family === "offer.drink");
  expect(fresh[0]!.reasons.some(r => r.fact.startsWith("already told"))).toBe(false);
});

test("nothing is said about what only the other person knows", () => {
  const memory = talkMemory(TALK_DEFAULT, hashedNear());
  const all = memory.propose(me(), [{ ...partner, seen: { action: "read", taskId: "t1" } }]);
  expect(all.map(c => c.family).sort()).toEqual(["ask.day", "ask.read"]);
  expect(all.flatMap(c => c.lines).join(" ")).not.toMatch(/tired|hungry|market|mate/i);
  // A stranger gets no talk at all from this chooser.
  expect(memory.propose(me(), [])).toEqual([]);
});

test("a reply answers what was asked from the speaker's own record, and yes becomes an act of their own", () => {
  const memory = talkMemory(TALK_DEFAULT, hashedNear());
  const heard = { line: "l1", text: "I made mate. Want some?", from: "b", at: 98 };
  memory.hear(heard, 98);
  const thirsty = me({ thirst: .7, habit: "mate" }), replies = memory.propose(thirsty, [partner], heard);
  expect(replies.map(c => c.family).sort()).toEqual(["want.no", "want.yes"]);
  const yes = replies.find(c => c.family === "want.yes")!;
  expect(yes.score).toBeGreaterThan(replies.find(c => c.family === "want.no")!.score);
  memory.said(yes, yes.lines[0]!, 101);
  expect(memory.commitments(120)).toMatchObject([{ goal: "pour", with: "b", item: "mate" }]);
  // Somebody who does not drink mate has no yes to give.
  const other = talkMemory(TALK_DEFAULT, hashedNear());
  expect(other.propose(me({ thirst: .7, habit: "tea" }), [partner], heard).map(c => c.family)).toEqual(["want.no"]);
  // A statement asks for nothing: a nod is one of the choices.
  const tell = { line: "l2", text: "I'm tired.", from: "b", at: 98 };
  expect(other.propose(me({ busy: true, sociability: .2 }), [partner], tell).sort((a, b) => b.score - a.score)[0]!.nod).toBe(true);
});

test("a worry comes up by itself with somebody close, stays hidden from the person it concerns, and the listener goes on caring", () => {
  const teller = talkMemory(TALK_DEFAULT, hashedNear()), listener = talkMemory(TALK_DEFAULT, hashedNear());
  const worried = me({ subjects: [{ id: "w1", kind: "worry", form: "clause", words: "my father forgets his pills", weight: 3 },
    { id: "w2", kind: "worry", form: "thing", words: "the surprise for Bea", about: "Bea", hidden: true }] });
  // Not as the first words of the day.
  expect(teller.propose(worried, [partner]).some(c => c.subject === "worry")).toBe(false);
  teller.hear({ line: "l0", text: "Mm.", from: "b", at: 90 }, 90);
  const lines = teller.propose(worried, [partner]).filter(c => c.subject === "worry");
  expect(lines.map(c => c.family)).toEqual(["worry.clause"]);
  expect(lines[0]!.sources).toEqual(["mind"]);
  // An acquaintance does not get it.
  expect(teller.propose(worried, [{ ...partner, relation: "familiar" }]).some(c => c.subject === "worry")).toBe(false);
  expect(teller.propose(worried, [{ ...partner, relation: "child" }]).some(c => c.subject === "worry")).toBe(false);
  teller.said(lines[0]!, lines[0]!.lines[0]!, 100);
  const heard = { line: "l1", text: lines[0]!.lines[0]!, from: "b", at: 100 };
  listener.hear(heard, 101);
  const care = listener.propose(me({ now: 102 }), [partner], heard).map(c => c.family);
  expect(care).toEqual(expect.arrayContaining(["ack.worry", "ask.worry"]));
  // Ten minutes later the listener still thinks of it.
  expect(listener.propose(me({ now: 900 }), [partner]).map(c => c.family)).toContain("ask.worry.still");
  // Asked how bad it is, the answer follows the weight of the worry.
  const asked = { line: "l2", text: "Is it very bad?", from: "b", at: 104 };
  teller.hear(asked, 104);
  expect(teller.propose({ ...worried, now: 105 }, [partner], asked).map(c => c.family)).toEqual(["ans.worry.heavy"]);
});
