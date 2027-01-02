import { expect, test } from "vitest";
import { parse, render } from "./personal-talk-lines.ts";
import { hashedNear } from "./personal-talk-near.ts";
import { addMoves, checkVoice, fitSubjects, sheetLines, voiceForms, voiceReader, voiceSubjects, voicesOf, type VoiceCard, type VoiceSheet } from "./personal-talk-voice.ts";
import { TALK_DEFAULT, talkMemory, type TalkOther, type TalkSelf } from "./personal-talk.ts";

const card: VoiceCard = { ids: ["lucia", "diego", "bruno"], secrets: ["she heard Mom say Madrid"],
  texts: ["Alma Ruiz", "Learn the seven times table by heart, and feed the snails in the jar.", "An ambulance went down Rivadavia with no siren. she heard Mom say Madrid. Bruno Sosa borrows the green pencil."] };
const raw = (more: object = {}) => ({ form: "voice-1", person: "alma", age: 8, subjects: [
  { part: "aims", quote: "Learn the seven times table by heart", knows: ["lucia"], first: { close: ["I almost know the seven times table. Almost!"], known: ["I'm learning the seven times table."] }, later: { close: ["Still not all the sevens."] } },
  { part: "worries", quote: "she heard Mom say Madrid", weight: 2, not_to: ["lucia"], first: { close: ["Mom said Madrid. I heard it."] } },
], moves: { greet: { close: ["Hi hi!"] }, doing: { close: ["Look, I'm {doing}!"] }, comfort: { close: ["Do you want a hug?"] }, ask_back: { close: ["Now you!"] }, end: { close: ["Okay okay."] } }, ...more });
const whys = (sheet: object) => checkVoice(sheet, card).left.map(l => l.why);
const one = (line: string, move = "end") => whys(raw({ moves: { [move]: { close: [line] } } }))[0];

test("a sheet that holds is kept whole, and a checked sheet stays the same when it is checked again", () => {
  const { sheet, left } = checkVoice(raw(), card);
  expect(left).toEqual([]);
  expect(sheet?.subjects).toHaveLength(2);
  expect(JSON.stringify(checkVoice(sheet).sheet)).toBe(JSON.stringify(sheet));
});

test("a bad line is left out with its reason, and the rest of the sheet stays", () => {
  expect(one("I really think that you should not worry about any of it at all, okay?")).toBe("more than 14 words");
  expect(one("Fine, {place} then.")).toBe("no slot may stand here");
  expect(one("Look at me!", "doing")).toBe("needs the slot {doing} once and no other");
  expect(one("okay", "comfort")).toBe("equal to a line of the general table");
  expect(whys(raw({ moves: { greet: { close: ["Hi hi!"] }, end: { close: ["Hi hi!"] } } }))).toEqual(["twice in this sheet"]);
  expect(one("See you tomorrow.")).toBe("a date, an hour or a time word that can be wrong later");
  expect(one("Back at 9.")).toBe("a date, an hour or a time word that can be wrong later");
  expect(one("Say hello to Federico.")).toBe("a name that is not on the card: Federico");
  // A word outside the card and everyday speech removes nothing. The line is kept and marked for a reader.
  const odd = checkVoice(raw({ moves: { end: { close: ["I lost my bicycle."] } } }), card);
  expect([odd.left, odd.sheet?.moves.end?.close, odd.marked[0]?.why]).toEqual([[], ["I lost my bicycle."], "a word that neither the card nor everyday speech holds: bicycl"]);
  // The last word of a talk may be one that everybody has. Any other move needs words of its own.
  expect(one("Right.")).toBeUndefined();
  expect(one("Okay, yes!", "accept")).toBe("equal to a line of the general table");
  // A word that only a hidden thing holds gives it away in any other line.
  expect(one("Madrid again.")).toBe("gives away what is hidden");
  expect(checkVoice(raw({ moves: { end: { close: ["Oh. Right.", "See you tomorrow."] } } }), card).sheet?.moves.end?.close).toEqual(["Oh. Right."]);
});

test("a subject needs its words in the card, a secret needs a name, and a hidden thing has no line for a stranger", () => {
  const subject = (s: object) => checkVoice(raw({ subjects: [s] }), card);
  expect(subject({ part: "mind", quote: "An octopus has three hearts", first: { close: ["Three hearts!"] } }).left[0]?.why).toBe("the quote is not in the card");
  expect(subject({ part: "worries", quote: "she heard Mom say Madrid", first: { close: ["Mom said Madrid."] } }).left[0]?.why).toBe("the record marks this secret: say in not_to from whom");
  expect(subject({ part: "aims", quote: "feed the snails in the jar", knows: ["rosa"], first: { close: ["Snails first."] } }).left[0]?.why).toBe("nobody of that id on the card");
  const hidden = subject({ part: "worries", quote: "she heard Mom say Madrid", not_to: ["lucia"], first: { close: ["Mom said Madrid."], stranger: ["My mom said Madrid."] } });
  expect(hidden.left[0]?.why).toBe("hidden from somebody, so not for a stranger");
  expect(hidden.sheet?.subjects[0]?.first).toEqual({ close: ["Mom said Madrid."] });
  expect(subject({ part: "worries", quote: "she heard Mom say Madrid", not_to: "anybody", first: { close: ["Mom said Madrid."] } }).left[0]?.why).toBe("hidden from everybody");
});

test("the moves of the second round add to a sheet, serve several lines of the table, and are read as the answer to the own question", () => {
  const more = { person: "alma", moves: { greet: { close: ["Hi hi!", "You!"] }, nothing_special: { close: ["Nothing. Just stuff."] }, going: { close: ["I have to go to {place}."] }, leaving: { close: ["Bye, I'm off to {place}!"] }, halfway: { close: ["In the middle!"] } } };
  const added = checkVoice(addMoves(raw(), more), card);
  expect(added.left).toEqual([]);
  expect(added.sheet?.moves.greet?.close).toEqual(["Hi hi!", "You!"]);
  expect(checkVoice(raw({ moves: { going: { close: ["I have to go."] } } }), card).left[0]?.why).toBe("needs the slot {place} once and no other");
  expect(checkVoice(raw({ moves: { ask_day: { close: ["What do we do today?", "What do we do tonight?"] }, ask_how: { close: ["Is it good today?"] } } }), card).left.map(l => l.line)).toEqual(["What do we do tonight?", "Is it good today?"]);
  const sheet = added.sheet as VoiceSheet, own = voiceForms(sheet), reader = voiceReader([sheet]);
  expect(render("plan.soon", { place: "the shop" }, { own, near: "close" })).toEqual(["Bye, I'm off to the shop!"]);
  expect(render("plan.later", { place: "Nico's" }, { own, near: "close" })).toEqual(["I have to go to Nico's."]);
  expect(reader.read("Bye, I'm off to the shop!")).toMatchObject({ family: { id: "plan.soon" }, slots: { place: "the shop" } });
  expect(render("plan", { place: "the shop", time: "09:30" }, { own, near: "close" })).toEqual(["I have to go to the shop."]);
  expect(render("ans.day.none", {}, { own, near: "close" })).toEqual(["Nothing. Just stuff."]);
  expect(render("ans.mid", { doing: "drawing" }, { own, near: "close" })).toEqual(["In the middle!"]);
  expect(reader.read("I have to go to Nico's.")).toMatchObject({ family: { id: "plan.later" }, slots: { place: "Nico's" } });
  expect(reader.read("Nothing. Just stuff.")?.family.id).toBe("ans.plain");
  expect(reader.read("Nothing. Just stuff.", "day")?.family.id).toBe("ans.day.none");
  expect(reader.read("Nothing. Just stuff.", "progress")?.family.id).toBe("ans.idle");
});

test("a reader names lines by number, and those lines are taken out", () => {
  const sheet = checkVoice(raw(), card).sheet as VoiceSheet, lines = sheetLines(sheet);
  expect(lines.slice(0, 4).map(l => l.n + " " + l.where + " " + l.line)).toEqual(["1 subjects/1/first/close I almost know the seven times table. Almost!", "2 subjects/1/first/known I'm learning the seven times table.",
    "3 subjects/1/later/close Still not all the sevens.", "4 subjects/2/first/close Mom said Madrid. I heard it."]);
  sheetLines(sheet, new Set([2, 3, 5]));
  expect([sheet.subjects[0]?.first, sheet.subjects[0]?.later, sheet.moves.greet, sheet.moves.doing]).toEqual([{ close: ["I almost know the seven times table. Almost!"] }, {}, {}, { close: ["Look, I'm {doing}!"] }]);
});

const sheet = checkVoice(raw(), card).sheet as VoiceSheet, subjects = voiceSubjects(sheet);
const told = new Set<string>(), fit = (id: string, relation: TalkOther["relation"], spoke = true) => fitSubjects(subjects, { id, name: id, relation }, spoke, k => told.has(k), () => -1, true).map(f => f.lines);

test("a person asks from own facts whether this listener knows it: then the short later form or nothing", () => {
  expect(fit("diego", "parent")).toEqual([["I almost know the seven times table. Almost!"], ["Mom said Madrid. I heard it."]]);
  // Lucía lives with the tables, and the other thing is hidden from her.
  expect(fit("lucia", "parent")).toEqual([["Still not all the sevens."]]);
  // A worry is not the first word of the day. Somebody known hears the plain form, a stranger nothing.
  expect(fit("diego", "parent", false)).toEqual([["I almost know the seven times table. Almost!"]]);
  expect(fit("mara", "familiar")).toEqual([["I'm learning the seven times table."]]);
  expect(fit("nico", "unfamiliar")).toEqual([]);
  told.add("mind/voice/1");
  expect(fit("diego", "parent")[0]).toEqual(["Still not all the sevens."]);
  // Without ready ways nothing of a record is told in its written form.
  expect(fitSubjects([{ id: "x", kind: "mind", form: "clause", words: "the coach shouted at me" }], { id: "b", name: "Bea", relation: "partner" }, true, () => false, () => -1, true)).toEqual([]);
});

test("a heard line of any sheet is read as what it is, and the table is read as before", () => {
  const reader = voiceReader([sheet]);
  expect(reader.read("Still not all the sevens.")?.family.id).toBe("goal");
  expect(reader.read("Mom said Madrid. I heard it.")?.family).toMatchObject({ id: "worry.clause", subject: "worry" });
  expect(reader.read("Look, I'm folding boats!")).toMatchObject({ family: { id: "doing" }, slots: { doing: "folding boats" } });
  expect(reader.read("Do you want a hug?")?.family.id).toBe("ack.worry");
  expect(reader.read("Not yet. Now you!")).toMatchObject({ family: { id: "ans.eaten.no" }, askBack: true });
  expect(reader.read("Are you hungry?")).toEqual(parse("Are you hungry?"));
  expect(reader.greets("Hi hi!") && !reader.greets("Hello.") && !reader.read("Hi hi!")).toBe(true);
  expect(voiceReader([]).read("Still not all the sevens.")).toBeUndefined();
});

test("the common moves come in the person's own words for this listener, and the table stands without a sheet", () => {
  const own = voiceForms(sheet);
  expect(render("doing", { doing: "drawing" }, { who: "alma", own, near: "close" })).toEqual(["Look, I'm drawing!"]);
  expect(render("doing", { doing: "drawing" }, { who: "alma", own, near: "stranger" })).toEqual(render("doing", { doing: "drawing" }, { who: "alma" }));
  expect(render("ans.eaten.no", {}, { own, back: sheet.moves.ask_back, near: "close" }, false, true)[0]).toBe("Not yet. Now you!");
  expect(render("ack", {}, { who: "alma", own, near: "close" })).toContain("Okay okay.");
  const right = render("ack", {}, { own: { ack: { close: ["Right.", "Okay."] } }, near: "close" });
  expect(right.filter(l => l === "Right.")).toHaveLength(1);
});

test("with the voice rule an aim is said only in a ready way, and a day with aims but no sheet gets a short answer", () => {
  const partner: TalkOther = { id: "diego", name: "Diego", relation: "parent", warmth: .9 };
  const me = (more: Partial<TalkSelf>): TalkSelf => ({ now: 100, manner: "young", playful: false, sociability: .6, openness: .6, company: .6, hunger: .2, tiredness: .2, thirst: .2, busy: false, facts: [],
    clauses: [{ words: "learn the seven times table by heart", names: [], secret: false }], ...more });
  const lines = (self: TalkSelf, asked?: string) => {
    const memory = talkMemory(TALK_DEFAULT, hashedNear(), voiceReader([sheet]).read);
    const pending = asked ? { line: "l1", text: asked, from: "diego", at: 99 } : undefined;
    if (pending) memory.hear(pending, 100);
    return memory.propose(self, [partner], pending).flatMap(c => c.lines);
  };
  expect(lines(me({}))).toContain("I want to learn the seven times table by heart.");
  expect(lines(me({ sheetOnly: true })).some(l => /seven/.test(l))).toBe(false);
  expect(lines(me({ sheetOnly: true, subjects }))).toContain("I almost know the seven times table. Almost!");
  expect(lines(me({ sheetOnly: true }), "What are you up to today?")).toContain("This and that.");
  expect(lines(me({ sheetOnly: true, subjects }), "What are you up to today?")).toEqual(expect.arrayContaining(["I almost know the seven times table. Almost!"]));
});

test("a line that fits the sheets of two people is read the same way whatever the order of the sheets", () => {
  // A run has the sheets in the order of its file, a replay in the order of the first steps. Both must hear the same thing.
  const elena = { form: "voice-1", person: "elena", age: 70, subjects: [], moves: { leaving: { known: ["I have to get to {place}."] } } };
  const vale = { form: "voice-1", person: "vale", age: 40, subjects: [], moves: { going: { close: ["I have to get to {place} at some point."] } } };
  const heard = "I have to get to the shop at some point.", run = voicesOf([elena, vale]), replay = voicesOf([{ ...vale, tick: 3 }, { ...elena, tick: 9 }]);
  expect(run.map(s => s.person)).toEqual(["elena", "vale"]);
  expect(replay.map(s => s.person)).toEqual(run.map(s => s.person));
  const reading = (sheets: VoiceSheet[]) => { const p = voiceReader(sheets).read(heard); return [p?.family.id, p?.slots.place]; };
  expect(reading(replay)).toEqual(reading(run));
});
